import { PerlinaBotEventContext } from '@core/event/context'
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
import type { PerlinaBotLogger } from '@core/logger'
import { PerlinaBotAdapterRegistry } from '@core/adapter'

export class PerlinaBotPluginHost {
    #plugins: PerlinaBotLoadedPlugin[]
    readonly #dispatcher: PerlinaBotEventDispatcher
    readonly #adapters: PerlinaBotAdapterRegistry
    #logger: PerlinaBotLogger
    #setup = false
    constructor(
        plugins: PerlinaBotLoadedPlugin[],
        config: PerlinaBotBasicConfig,
        logger: PerlinaBotLogger,
    ) {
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
        const context = new PerlinaBotEventContext(event, this)
        try {
            await guard(
                {
                    scope: 'Adapter-Emit',
                    eventType: event.event_type,
                    platform,
                },
                () => this.#dispatcher.dispatch(event, context),
            )
        } catch (error) {
            this.#logger.error(
                '事件处理失败',
                {
                    eventType: event.event_type,
                    platform,
                },
                error,
            )
        }
    }
}
