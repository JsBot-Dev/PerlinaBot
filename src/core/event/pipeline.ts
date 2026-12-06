import type { PerlinaBotEvent } from '@core/types'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotMiddleware } from '@core/plugin/types'
import { guard } from '@core/helpers'
import type { PerlinaBotEventContext } from './context'
import type { PerlinaBotHandler } from './handler'

export type PerlinaBotMiddlewareOutcome = 'Continue' | 'Stopped' | 'Aborted'

export class PerlinaBotMiddlewarePipeline {
    readonly #middlewares: PerlinaBotMiddleware[] = []
    readonly #logger: PerlinaBotLogger
    constructor(logger: PerlinaBotLogger) {
        this.#logger = logger
    }
    use(plugin: string, handler: PerlinaBotHandler): void {
        this.#middlewares.push({ plugin, handler })
    }
    async run(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): Promise<PerlinaBotMiddlewareOutcome> {
        for (const middleware of this.#middlewares) {
            if (context.signal.aborted) return 'Aborted'

            if (context.stopped) return 'Stopped'

            try {
                await guard(
                    {
                        scope: 'Middleware',
                        plugin: middleware.plugin,
                        eventType: event.event_type,
                        platform: `${event.platform.type}:${event.platform.name}`,
                    },
                    () => middleware.handler(context.narrow<typeof event>()),
                )
            } catch (error) {
                // 错误隔离：记录后继续执行下一个中间件
                this.#logger.error(
                    '中间件执行失败',
                    {
                        plugin: middleware.plugin,
                        eventType: event.event_type,
                    },
                    error,
                )
            }
        }

        if (context.signal.aborted) return 'Aborted'

        if (context.stopped) return 'Stopped'

        return 'Continue'
    }
    get size(): number {
        return this.#middlewares.length
    }
}
