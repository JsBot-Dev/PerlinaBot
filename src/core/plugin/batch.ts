import { PerlinaBotPluginContext, type PluginRegistration } from './context'
import type { PerlinaBotAdapter, PerlinaBotPluginDispose } from './types'
import {
    PerlinaBotCommandTreeBuilder,
    type PerlinaBotCommandNode,
} from '@core/command'
import type { PerlinaBotHandler, PerlinaBotNotify } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'

function sealCommand(node: PerlinaBotCommandNode): void {
    for (const child of node.subcommands) sealCommand(child)
    Object.freeze(node.subcommands)
    Object.freeze(node)
}

export class PerlinaBotPluginRegistrationBatch implements PluginRegistration {
    readonly context: PerlinaBotPluginContext
    readonly #tree: PerlinaBotCommandTreeBuilder
    readonly #adapters: PerlinaBotAdapter[] = []
    readonly #middlewares: PerlinaBotHandler[] = []
    readonly #subscriptions: PerlinaBotNotify[] = []
    readonly #disposers: PerlinaBotPluginDispose[] = []
    #closed = false
    constructor(
        readonly name: string,
        logger: PerlinaBotLogger,
    ) {
        this.#tree = new PerlinaBotCommandTreeBuilder(logger)
        this.context = new PerlinaBotPluginContext(name, this)
    }
    close(): void {
        this.#closed = true
        for (const command of this.#tree.commands) sealCommand(command)
    }
    #assertOpen(): void {
        if (this.#closed) {
            throw new Error(`插件 ${this.name} 的注册阶段已结束`)
        }
    }
    command(name: string) {
        this.#assertOpen()
        return this.#tree.command(this.name, name)
    }
    adapter(adapter: PerlinaBotAdapter): void {
        this.#assertOpen()
        this.#adapters.push(adapter)
    }
    middleware(handler: PerlinaBotHandler): void {
        this.#assertOpen()
        this.#middlewares.push(handler)
    }
    on(
        event_type: PerlinaBotNotify['event_type'],
        handler: PerlinaBotHandler,
    ): void {
        this.#assertOpen()
        this.#subscriptions.push({ plugin: this.name, event_type, handler })
    }
    onStop(dispose: PerlinaBotPluginDispose): void {
        this.#assertOpen()
        this.#disposers.push(dispose)
    }
    get commands(): readonly PerlinaBotCommandNode[] {
        return this.#tree.commands
    }
    get adapters(): readonly PerlinaBotAdapter[] {
        return this.#adapters
    }
    get middlewares(): readonly PerlinaBotHandler[] {
        return this.#middlewares
    }
    get subscriptions(): readonly PerlinaBotNotify[] {
        return this.#subscriptions
    }
    get disposers(): readonly PerlinaBotPluginDispose[] {
        return this.#disposers
    }
}
