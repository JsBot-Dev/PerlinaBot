import type { PerlinaBotPluginDispose } from './types'
import type { PerlinaBotAdapter } from '@core/adapter/types'
import type { PerlinaBotCommandBuilder } from '@core/command/builder'
import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotEventOf, PerlinaBotEventType } from '@core/types'

export interface PluginRegistration {
    command(name: string): PerlinaBotCommandBuilder
    adapter(adapter: PerlinaBotAdapter): void
    middleware(handler: PerlinaBotHandler): void
    on(
        type: PerlinaBotEventType | 'All-Event',
        handler: PerlinaBotHandler,
    ): void
    onStop(dispose: PerlinaBotPluginDispose): void
}
export class PerlinaBotPluginContext {
    readonly name: string
    readonly #registration: PluginRegistration
    constructor(name: string, registration: PluginRegistration) {
        this.name = name
        this.#registration = registration
    }
    command(name: string): PerlinaBotCommandBuilder {
        return this.#registration.command(name)
    }
    adapter(handler: PerlinaBotAdapter): void {
        this.#registration.adapter(handler)
    }
    middleware(handler: PerlinaBotHandler): void {
        this.#registration.middleware(handler)
    }
    onStop(dispose: PerlinaBotPluginDispose): void {
        this.#registration.onStop(dispose)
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
            this.#registration.on('All-Event', event_typeOrHandler)
            return
        }

        if (!handler) {
            throw new Error('on(event_type,handler) requires handler')
        }

        this.#registration.on(event_typeOrHandler, handler)
    }
}
