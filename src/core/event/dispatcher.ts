import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotLogger } from '@core/logger'
import type {
    PerlinaBotEvent,
    PerlinaBotEventOf,
    PerlinaBotEventType,
    PerlinaBotMessageEvent,
} from '@core/types'
import { guard } from '@core/helpers'
import { PerlinaBotCommandRouter } from '@core/command/router'
import type {
    PerlinaBotCommandBuilder,
    PerlinaBotCommandMatch,
} from '@core/command'
import type { PerlinaBotEventContext } from './context'
import type { PerlinaBotHandler, PerlinaBotNotify } from './handler'
import { PerlinaBotMiddlewarePipeline } from './pipeline'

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
    command(plugin: string, name: string): PerlinaBotCommandBuilder {
        return this.#router.register(plugin, name)
    }
    middleware(plugin: string, handler: PerlinaBotHandler): void {
        this.#middlewares.use(plugin, handler)
    }
    on(
        plugin: string,
        event_type: 'All-Event',
        handler: PerlinaBotHandler,
    ): void
    on<E extends PerlinaBotEventType>(
        plugin: string,
        event_type: E,
        handler: PerlinaBotHandler<PerlinaBotEventOf<E>>,
    ): void
    on(
        plugin: string,
        event_type: PerlinaBotEventType | 'All-Event',
        handler: PerlinaBotHandler,
    ) {
        this.#notifies.push({
            event_type,
            plugin,
            handler,
        })
    }
    async dispatch(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): Promise<void> {
        const platform = `${event.platform.type}:${event.platform.name}`
        if (event.event_type === 'Message' && event.direction === 'Outgoing') {
            return
        }

        const outcome = await this.#middlewares.run(event, context)
        if (outcome !== 'Continue') return

        for (const notify of this.#notifies) {
            if (
                notify.event_type !== 'All-Event' &&
                notify.event_type !== event.event_type
            ) {
                continue
            }

            if (context.signal.aborted || context.stopped) return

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

        if (context.signal.aborted || context.stopped) return

        if (event.event_type === 'Message') {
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
            () => handler(context.narrow<PerlinaBotMessageEvent>()),
        )
    }
    get commandCount(): number {
        return this.#router.size
    }
    get middlewareCount(): number {
        return this.#middlewares.size
    }
}
