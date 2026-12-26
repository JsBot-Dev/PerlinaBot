import { PerlinaBotCommandTreeBuilder } from './builder'
import type { PerlinaBotCommandMatch, PerlinaBotCommandNode } from './node'
import { normalizeToSegments } from '@core/helpers'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotMessageEvent } from '@core/types'

export interface PerlinaBotCommandRouterOptions {
    prefix: string[]
    logger: PerlinaBotLogger
}

function countCommands(nodes: readonly PerlinaBotCommandNode[]): number {
    return nodes.reduce(
        (count, node) =>
            count + (node.handler ? 1 : 0) + countCommands(node.subcommands),
        0,
    )
}

export class PerlinaBotCommandRouter {
    readonly #tree: PerlinaBotCommandTreeBuilder
    readonly #prefix: string[]
    constructor(options: PerlinaBotCommandRouterOptions) {
        this.#prefix = options.prefix
        this.#tree = new PerlinaBotCommandTreeBuilder(options.logger)
    }
    mergeCommandRoots(roots: readonly PerlinaBotCommandNode[]): void {
        this.#tree.mergeRoots(roots)
    }
    lookup(event: PerlinaBotMessageEvent): PerlinaBotCommandMatch | undefined {
        const text = normalizeToSegments(event.message).find(
            (segment) => segment.type === 'text',
        )?.text
        if (!text) {
            return undefined
        }
        let matched: string | undefined
        for (const prefix of this.#prefix) {
            if (
                text.startsWith(prefix) &&
                (matched === undefined || prefix.length > matched.length)
            ) {
                matched = prefix
            }
        }
        if (matched === undefined) return undefined
        const body = text.slice(matched.length).trim()
        if (!body) {
            return undefined
        }

        return this.#tree.resolve(body.split(/[. ]+/))
    }
    get size(): number {
        return countCommands(this.#tree.commands)
    }
}
