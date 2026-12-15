import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotMessageEvent } from '@core/types'
import { normalizeToSegments } from '@core/helpers'
import type { PerlinaBotCommandBuilder } from './builder'
import { PerlinaBotCommandTreeBuilder } from './builder'
import type { PerlinaBotCommandMatch, PerlinaBotCommandNode } from './node'

export interface PerlinaBotCommandRouterOptions {
    prefix: string
    logger: PerlinaBotLogger
}

function countCommands(nodes: readonly PerlinaBotCommandNode[]): number {
    return nodes.reduce(
        (count, node) => count + 1 + countCommands(node.subcommands),
        0,
    )
}

export class PerlinaBotCommandRouter {
    readonly #tree: PerlinaBotCommandTreeBuilder
    readonly #prefix: string
    readonly #logger: PerlinaBotLogger
    constructor(options: PerlinaBotCommandRouterOptions) {
        this.#prefix = options.prefix
        this.#logger = options.logger
        this.#tree = new PerlinaBotCommandTreeBuilder(this.#logger)
    }
    register(plugin: string, name: string): PerlinaBotCommandBuilder {
        const existing = this.#tree.commands.find((node) => node.name === name)
        if (existing && existing.plugin !== plugin) {
            this.#logger.warn('命令名冲突，后注册者覆盖', {
                command: name,
                owner: existing.plugin,
                plugin,
            })
        }

        return this.#tree.command(plugin, name)
    }
    lookup(event: PerlinaBotMessageEvent): PerlinaBotCommandMatch | undefined {
        const text = normalizeToSegments(event.message).find(
            (segment) => segment.type === 'text',
        )?.text
        if (!text || !text.startsWith(this.#prefix)) {
            return undefined
        }

        const body = text.slice(this.#prefix.length).trim()
        if (!body) {
            return undefined
        }

        return this.#tree.resolve(body.split(/[. ]+/))
    }
    get size(): number {
        return countCommands(this.#tree.commands)
    }
}
