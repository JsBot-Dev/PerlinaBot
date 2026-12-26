import type { PerlinaBotEventContext } from './context'
import type { PerlinaBotHandler, PerlinaBotNotify } from './handler'
import { PerlinaBotMiddlewarePipeline } from './pipeline'
import type {
    PerlinaBotCommandMatch,
    PerlinaBotCommandNode,
} from '@core/command'
import { PerlinaBotCommandRouter } from '@core/command/router'
import type { PerlinaBotBasicConfig } from '@core/config'
import { guard } from '@core/helpers'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotEvent, PerlinaBotMessageEvent } from '@core/types'

export class PerlinaBotEventDispatcher {
    readonly #router: PerlinaBotCommandRouter
    readonly #middlewares: PerlinaBotMiddlewarePipeline
    readonly #logger: PerlinaBotLogger
    readonly #notifies: PerlinaBotNotify[] = []
    constructor(config: PerlinaBotBasicConfig, logger: PerlinaBotLogger) {
        this.#logger = logger
        this.#router = new PerlinaBotCommandRouter({
            prefix: config.plugin.command.prefix,
            logger: logger.child('Command'),
        })
        this.#middlewares = new PerlinaBotMiddlewarePipeline(
            logger.child('Middleware'),
        )
    }
    commitCommands(roots: readonly PerlinaBotCommandNode[]): void {
        this.#router.mergeCommandRoots(roots)
    }
    middleware(plugin: string, handler: PerlinaBotHandler): void {
        this.#middlewares.use(plugin, handler)
    }
    on(notify: PerlinaBotNotify): void {
        this.#notifies.push(notify)
    }
    async dispatch(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): Promise<void> {
        const platform = `${event.platform.type}:${event.platform.name}`

        const outcome = await this.#middlewares.run(event, context)
        if (outcome !== 'Continue') return

        for (const notify of this.#notifies) {
            if (
                notify.event_type !== 'All-Event' &&
                notify.event_type !== event.event_type
            ) {
                continue
            }

            if (context.stopped) return

            try {
                await guard(
                    {
                        scope: 'Notify',
                        plugin: notify.plugin,
                        eventType: event.event_type,
                        platform,
                    },
                    () => notify.handler(context.narrow<typeof event>()),
                )
            } catch (error) {
                // 错误隔离：插件订阅异常不影响后续订阅与命令分发
                this.#logger.error(
                    '事件订阅执行失败',
                    {
                        plugin: notify.plugin,
                        eventType: event.event_type,
                    },
                    error,
                )
            }
        }

        if (context.stopped) return

        if (event.event_type === 'Message') {
            if (event.direction === 'Outgoing') return

            const match = this.#router.lookup(event)
            if (match) await this.#execute(event, context, match, platform)
        }
    }
    async #execute(
        event: PerlinaBotMessageEvent,
        context: PerlinaBotEventContext,
        match: PerlinaBotCommandMatch,
        platform: string,
    ) {
        if (match.node.conflicts) return

        const handler = match.node.handler
        if (!handler) {
            this.#logger.warn('命令没有处理器', {
                command: match.path.join(' '),
                plugin: match.node.plugin,
                platform,
            })
            return
        }

        await guard(
            {
                scope: 'Command',
                plugin: match.node.plugin,
                command: match.path.join(' '),
                eventType: event.event_type,
                platform,
            },
            () =>
                handler(
                    context.narrow<PerlinaBotMessageEvent>().withCommand(match),
                ),
        )
    }
    get commandCount(): number {
        return this.#router.size
    }
    get middlewareCount(): number {
        return this.#middlewares.size
    }
}
