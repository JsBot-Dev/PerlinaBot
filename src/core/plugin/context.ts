import type { PerlinaBotCommandNode } from '@core/command'
import {
    PerlinaBotCommandTreeBuilder,
    type PerlinaBotCommandBuilder,
} from '@core/command/builder'
import type { PerlinaBotAdapter, PerlinaBotMiddleware } from './types'
import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'

export interface PerlinaBotPluginContextInter {
    readonly id: string
    command(name: string): PerlinaBotCommandBuilder
    get commands(): readonly PerlinaBotCommandNode[]
    adapter(handler: PerlinaBotAdapter): void
    middleware(handler: PerlinaBotHandler): void
}
export class PerlinaBotPluginContext implements PerlinaBotPluginContextInter {
    readonly id: string
    readonly #tree: PerlinaBotCommandTreeBuilder
    readonly #adapters: PerlinaBotAdapter[]
    readonly #middlewares: PerlinaBotMiddleware[]
    readonly #logger: PerlinaBotLogger
    constructor(
        id: string,
        tree: PerlinaBotCommandTreeBuilder,
        adapters: PerlinaBotAdapter[],
        middlewares: PerlinaBotMiddleware[],
        logger: PerlinaBotLogger,
    ) {
        this.id = id
        this.#tree = tree
        this.#adapters = adapters
        this.#middlewares = middlewares
        this.#logger = logger
    }
    command(name: string): PerlinaBotCommandBuilder {
        this.#logger.debug('注册命令', { plugin: this.id, command: name })
        return this.#tree.command(this.id, name)
    }
    adapter(handler: PerlinaBotAdapter): void {
        this.#logger.debug('注册适配器', {
            plugin: this.id,
            platform: `${handler.platform.type}:${handler.platform.name}`,
        })
        this.#adapters.push(handler)
    }
    middleware(handler: PerlinaBotHandler): void {
        this.#logger.debug('注册中间件', { plugin: this.id })
        this.#middlewares.push({ plugin: this.id, handler })
    }
    get commands(): readonly PerlinaBotCommandNode[] {
        return [...this.#tree.commands]
    }
}
