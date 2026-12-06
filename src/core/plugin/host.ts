import type { PerlinaBotEventContext } from '@core/event/context'
import { PerlinaBotEventProcessor } from '@core/event/processor'
import { PerlinaBotEventDispatcher } from '@core/event/dispatcher'
import type {
    PerlinaBotEvent,
    PerlinaBotMessageTarget,
    PerlinaBotOutgoingMessage,
} from '@core/types'
import type { PerlinaBotLoadedPlugin } from './types'
import { PerlinaBotPluginContext } from './context'
import { guard, normalizeOutgoingMessage } from '@core/helpers'
import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotListener } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'
import { PerlinaBotAdapterRegistry } from '@core/adapter'

export class PerlinaBotPluginHost extends PerlinaBotEventProcessor {
    #plugins: PerlinaBotLoadedPlugin[]
    #handlers: Set<PerlinaBotListener> = new Set()
    readonly #dispatcher: PerlinaBotEventDispatcher
    readonly #adapters: PerlinaBotAdapterRegistry
    #logger: PerlinaBotLogger
    #setup = false
    constructor(
        plugins: PerlinaBotLoadedPlugin[],
        config: PerlinaBotBasicConfig,
        logger: PerlinaBotLogger,
    ) {
        super()
        this.#plugins = plugins
        this.#logger = logger
        this.#dispatcher = new PerlinaBotEventDispatcher(
            config,
            logger.child('Dispatch'),
        )
        this.#adapters = new PerlinaBotAdapterRegistry(logger.child('Adapter'))
    }
    async setup() {
        if (this.#setup) return

        for (const item of this.#plugins) {
            const ctx = new PerlinaBotPluginContext(
                item.id,
                this.#dispatcher,
                this.#adapters,
            )
            try {
                await guard({ scope: 'Plugin-Setup', plugin: item.id }, () =>
                    item.plugin(ctx, item.config),
                )
            } catch (error) {
                this.#logger.error('插件初始化失败', { plugin: item.id }, error)
            }
        }

        this.#setup = true
    }
    async start() {
        await this.#adapters.start((event) => this.#emit(event))
        if (this.#adapters.size === 0) {
            this.#logger.warn('没有成功启动任何适配器，将不会收发事件')
        }
    }
    async send(
        message: PerlinaBotOutgoingMessage,
        target: PerlinaBotMessageTarget,
    ) {
        return this.#adapters.send(normalizeOutgoingMessage(message), target)
    }
    async stop() {
        await this.#adapters.stop()
    }
    onEvent(handler: PerlinaBotListener) {
        this.#handlers.add(handler)
        return () => {
            this.#handlers.delete(handler)
        }
    }
    process(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): Promise<void> {
        return this.#dispatcher.dispatch(event, context)
    }
    get summary() {
        return {
            plugins: this.#plugins.length,
            commands: this.#dispatcher.commandCount,
            middlewares: this.#dispatcher.middlewareCount,
            adapters: this.#adapters.registeredCount,
        }
    }
    async #emit(event: PerlinaBotEvent) {
        const platform = `${event.platform.type}:${event.platform.name}`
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
