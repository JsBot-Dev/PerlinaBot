import type { PerlinaBotEventContext } from '@core/event/context'
import { PerlinaBotEventProcessor } from '@core/event/processor'
import type {
    PerlinaBotEvent,
    PerlinaBotMessageEvent,
    PerlinaBotMessageTarget,
    PerlinaBotOutgoingMessage,
} from '@core/types'
import type {
    PerlinaBotAdapter,
    PerlinaBotLoadedPlugin,
    PerlinaBotMiddleware,
} from './types'
import {
    PerlinaBotCommandTreeBuilder,
    type PerlinaBotCommandNode,
} from '@core/command'
import { PerlinaBotPluginContext } from './context'
import {
    guard,
    normalizeOutgoingMessage,
    normalizeToSegments,
} from '@core/helpers'
import type { PerlinaBotBasicConfig } from '@core/config'
import { PerlinaBotSendError } from '@core/types'
import type { PerlinaBotListener } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'

function countCommands(nodes: readonly PerlinaBotCommandNode[]): number {
    return nodes.reduce(
        (count, node) => count + 1 + countCommands(node.subcommands),
        0,
    )
}

export class PerlinaBotPluginHost extends PerlinaBotEventProcessor {
    #plugins: PerlinaBotLoadedPlugin[]
    #handlers: Set<PerlinaBotListener> = new Set()
    readonly #config: PerlinaBotBasicConfig
    readonly #tree = new PerlinaBotCommandTreeBuilder()
    readonly #adapters: PerlinaBotAdapter[] = []
    readonly #registry = new Map<string, PerlinaBotAdapter>()
    readonly #middlewares: PerlinaBotMiddleware[] = []
    readonly #disposes: Array<(() => void) | undefined> = []
    #logger: PerlinaBotLogger
    constructor(
        plugins: PerlinaBotLoadedPlugin[],
        config: PerlinaBotBasicConfig,
        logger: PerlinaBotLogger,
    ) {
        super()
        this.#plugins = plugins
        this.#config = config
        this.#logger = logger
    }
    set plugins(plugins: PerlinaBotLoadedPlugin[]) {
        this.#plugins.push(...plugins)
    }
    async setup() {
        for (const item of this.#plugins) {
            this.#logger.info('初始化插件', {
                plugin: item.id,
                name: item.name,
            })
            const ctx = new PerlinaBotPluginContext(
                item.id,
                this.#tree,
                this.#adapters,
                this.#middlewares,
                this.#logger.child(`Plugin:${item.id}`),
            )
            try {
                await guard({ scope: 'Plugin-Setup', plugin: item.id }, () =>
                    item.plugin(ctx, item.config),
                )
                this.#logger.debug('插件初始化完成', { plugin: item.id })
            } catch (error) {
                this.#logger.error('插件初始化失败', { plugin: item.id }, error)
            }
        }

        this.#logger.info('插件初始化汇总', {
            plugins: this.#plugins.length,
            commands: countCommands(this.#tree.commands),
            adapters: this.#adapters.length,
            middlewares: this.#middlewares.length,
        })
    }
    async start() {
        if (this.#adapters.length === 0) {
            this.#logger.warn('没有注册任何适配器，将不会收发事件')
        }

        for (const adapter of this.#adapters) {
            const key = `${adapter.platform.type}:${adapter.platform.name}`
            if (this.#registry.get(key)) {
                this.#logger.warn('适配器已注册，跳过', { platform: key })
                continue
            }

            this.#logger.info('启动适配器', { platform: key })
            try {
                const dispose = await guard(
                    {
                        scope: 'Adapter-Start',
                        platform: key,
                    },
                    () => adapter.start((event) => this.#emit(event)),
                )
                this.#registry.set(key, adapter)
                this.#disposes.push(dispose)
                this.#logger.info('适配器启动完成', { platform: key })
            } catch (error) {
                this.#logger.error('适配器启动失败', { platform: key }, error)
            }
        }

        this.#logger.info('适配器启动汇总', {
            adapters: this.#registry.size,
        })
    }
    async send(
        message: PerlinaBotOutgoingMessage,
        target: PerlinaBotMessageTarget,
    ) {
        const key = `${target.platform.type}:${target.platform.name}`
        const adapter = this.#registry.get(key)
        if (!adapter) {
            this.#logger.error('未找到适配器', { platform: key })
            throw new PerlinaBotSendError(`未找到平台 ${key} 的适配器`)
        }

        const segments = normalizeOutgoingMessage(message)
        const session =
            target.session.type === 'Group'
                ? target.session.group.group_id
                : target.session.user.user_id
        this.#logger.debug('发送消息', {
            platform: key,
            sessionType: target.session.type,
            session,
            segments: segments.map((segment) => segment.type),
        })

        const result = await guard(
            {
                scope: 'Adapter-Send',
                platform: key,
            },
            () => adapter.send(segments, target),
        )
        this.#logger.debug('消息发送完成', {
            platform: key,
            messageId: result.message_id,
        })
        return result
    }
    async stop() {
        this.#logger.info('停止 PluginHost')
        while (this.#disposes.length) {
            const dispose = await this.#disposes.shift()
            try {
                await guard({ scope: 'Adapter-Clean' }, () => dispose?.())
            } catch (error) {
                this.#logger.error('适配器清理失败', error)
            }
        }

        this.#registry.clear()
        this.#logger.info('PluginHost 已停止')
    }
    onEvent(handler: PerlinaBotListener) {
        this.#handlers.add(handler)
        return () => {
            this.#handlers.delete(handler)
        }
    }
    async process(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): Promise<void> {
        const platform = `${event.platform.type}:${event.platform.name}`
        if (event.event_type === 'Message' && event.direction === 'Outgoing') {
            this.#logger.debug('忽略出站消息', {
                platform,
                messageId: event.message_id,
            })
            return
        }

        this.#logger.debug('处理事件', {
            eventType: event.event_type,
            platform,
        })

        if (context.signal.aborted) return

        if (context.stopped) return

        for (const middleware of this.#middlewares) {
            if (context.signal.aborted || context.stopped) return

            this.#logger.debug('执行中间件', {
                plugin: middleware.plugin,
                eventType: event.event_type,
                platform,
            })
            await guard(
                {
                    scope: 'Middleware',
                    plugin: middleware.plugin,
                    eventType: event.event_type,
                    platform,
                },
                () => middleware.handler(event, context),
            )
        }

        if (context.signal.aborted || context.stopped) return

        switch (event.event_type) {
            case 'Message': {
                const prefix = this.#config.plugin.command.prefix
                const message = normalizeToSegments(event.message).find(
                    (segment) => segment.type === 'text',
                )?.text
                if (!message) return undefined

                if (message.startsWith(prefix)) {
                    const body = message.slice(prefix.length).trim()
                    if (!body) return undefined

                    const parts = body.split(/[. ]+/)
                    const match = this.#tree.resolve(parts)
                    if (!match) {
                        this.#logger.debug('未匹配的命令', {
                            platform,
                            messageId: event.message_id,
                        })
                        return undefined
                    }

                    const handler = match.node.handler
                    if (!handler) {
                        this.#logger.warn('命令没有处理器', {
                            command: match.path.join(' '),
                            plugin: match.node.plugin,
                            platform,
                        })
                        return undefined
                    }

                    this.#logger.debug('执行命令', {
                        command: match.path.join(' '),
                        plugin: match.node.plugin,
                        argCount: match.args.length,
                        platform,
                    })
                    return await guard(
                        {
                            scope: 'Command',
                            plugin: match.node.plugin,
                            command: match.path.join(' '),
                            eventType: event.event_type,
                            platform,
                        },
                        () =>
                            handler(
                                event,
                                context.narrow<PerlinaBotMessageEvent>(),
                            ),
                    )
                }

                break
            }
            case 'Notice':
            case 'Meta':
            case 'Request':
            default:
                this.#logger.debug('未处理的事件类型', {
                    eventType: event.event_type,
                    platform,
                })
        }
    }
    async #emit(event: PerlinaBotEvent) {
        const platform = `${event.platform.type}:${event.platform.name}`
        this.#logger.debug('分发适配器事件', {
            eventType: event.event_type,
            platform,
            handlers: this.#handlers.size,
        })
        for (const handler of this.#handlers) {
            try {
                await guard(
                    {
                        scope: 'Adapter-Emit',
                        eventType: event.event_type,
                        platform,
                    },
                    () => handler(event),
                )
            } catch (error) {
                this.#logger.error(
                    '适配器事件处理失败',
                    {
                        eventType: event.event_type,
                        platform,
                    },
                    error,
                )
            }
        }
    }
}
