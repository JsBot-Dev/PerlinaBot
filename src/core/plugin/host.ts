import { PerlinaBotPluginManager } from './manager'
import type { PerlinaBotPlugin } from './types'
import { PerlinaBotAdapterRegistry } from '@core/adapter'
import type { PerlinaBotBasicConfig } from '@core/config'
import { PerlinaBotEventContext } from '@core/event/context'
import { PerlinaBotEventDispatcher } from '@core/event/dispatcher'
import { guard, normalizeOutgoingMessage } from '@core/helpers'
import type { PerlinaBotLogger } from '@core/logger'
import {
    PerlinaBotSendError,
    type PerlinaBotEvent,
    type PerlinaBotMessageTarget,
    type PerlinaBotOutgoingMessage,
} from '@core/types'

interface PluginRuntime {
    dispatcher: PerlinaBotEventDispatcher
    adapters: PerlinaBotAdapterRegistry
    manager: PerlinaBotPluginManager
}

export class PerlinaBotPluginHost {
    #runtime: PluginRuntime | undefined
    #setup?: Promise<void>
    constructor(
        private readonly plugins: readonly PerlinaBotPlugin[],
        private readonly config: PerlinaBotBasicConfig,
        private readonly logger: PerlinaBotLogger,
    ) {}
    setup(): Promise<void> {
        return (this.#setup ??= this.#setupRuntime())
    }
    async #setupRuntime(): Promise<void> {
        const dispatcher = new PerlinaBotEventDispatcher(
            this.config,
            this.logger.child('Dispatch'),
        )
        const adapters = new PerlinaBotAdapterRegistry(
            this.logger.child('Adapter'),
        )
        const manager = new PerlinaBotPluginManager(
            this.logger.child('PluginManager'),
            dispatcher,
            adapters,
        )
        try {
            await manager.setup(this.plugins)
        } catch (error) {
            await manager.stop()
            throw error
        }
        this.#runtime = { dispatcher, adapters, manager }
    }
    async start() {
        const runtime = this.#runtime
        if (!runtime) throw new Error('插件运行时尚未就绪')
        await runtime.adapters.start((event) =>
            this.#emit(event, runtime.dispatcher),
        )
    }
    async send(
        message: PerlinaBotOutgoingMessage,
        target: PerlinaBotMessageTarget,
    ) {
        const runtime = this.#runtime
        if (!runtime) throw new PerlinaBotSendError('插件运行时尚未就绪')
        return runtime.adapters.send(normalizeOutgoingMessage(message), target)
    }
    async stop() {
        const runtime = this.#runtime
        if (!runtime) return
        this.#runtime = undefined
        try {
            await runtime.adapters.stop()
        } finally {
            await runtime.manager.stop()
        }
    }
    get summary() {
        const runtime = this.#runtime
        return {
            plugins: runtime?.manager.size ?? 0,
            commands: runtime?.dispatcher.commandCount ?? 0,
            middlewares: runtime?.dispatcher.middlewareCount ?? 0,
            adapters: runtime?.adapters.size ?? 0,
        }
    }
    async #emit(event: PerlinaBotEvent, dispatcher: PerlinaBotEventDispatcher) {
        const platform = `${event.platform.type}:${event.platform.name}`
        const context = new PerlinaBotEventContext(event, this)
        try {
            await guard(
                {
                    scope: 'Adapter-Emit',
                    eventType: event.event_type,
                    platform,
                },
                () => dispatcher.dispatch(event, context),
            )
        } catch (error) {
            this.logger.error(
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
