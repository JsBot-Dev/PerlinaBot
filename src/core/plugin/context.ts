import type { PerlinaBotCommandBuilder } from '@core/command/builder'
import type { PerlinaBotEventDispatcher } from '@core/event/dispatcher'
import type {
    PerlinaBotAdapter,
    PerlinaBotAdapterRegistrar,
} from '@core/adapter/types'
import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotEventOf, PerlinaBotEventType } from '@core/types'

export interface PerlinaBotPluginContextInter {
    readonly id: string
    command(name: string): PerlinaBotCommandBuilder
    adapter(handler: PerlinaBotAdapter): void
    middleware(handler: PerlinaBotHandler): void
    on(handler: PerlinaBotHandler): void
    on<E extends PerlinaBotEventType>(
        event_type: E,
        handler: PerlinaBotHandler<PerlinaBotEventOf<E>>,
    ): void
}
export class PerlinaBotPluginContext implements PerlinaBotPluginContextInter {
    readonly id: string
    readonly #dispatcher: PerlinaBotEventDispatcher
    readonly #adapters: PerlinaBotAdapterRegistrar
    constructor(
        id: string,
        dispatcher: PerlinaBotEventDispatcher,
        adapters: PerlinaBotAdapterRegistrar,
    ) {
        this.id = id
        this.#dispatcher = dispatcher
        this.#adapters = adapters
    }
    command(name: string): PerlinaBotCommandBuilder {
        return this.#dispatcher.command(this.id, name)
    }
    adapter(handler: PerlinaBotAdapter): void {
        this.#adapters.register(this.id, handler)
    }
    middleware(handler: PerlinaBotHandler): void {
        this.#dispatcher.middleware(this.id, handler)
    }
    on(handler: PerlinaBotHandler): void
    on<E extends PerlinaBotEventType>(
        event_type: E,
        handler: PerlinaBotHandler<PerlinaBotEventOf<E>>,
    ): void
    on(
        event_typeOrHandler: PerlinaBotEventType | PerlinaBotHandler,
        handler?: PerlinaBotHandler,
    ) {
        if (typeof event_typeOrHandler === 'function') {
            this.#dispatcher.on(this.id, 'All-Event', event_typeOrHandler)
            return
        }

        if (!handler) {
            throw new Error('on(event_type,handler) requires handler')
        }

        this.#dispatcher.on(this.id, event_typeOrHandler, handler)
    }
}
