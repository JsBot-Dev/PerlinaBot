import type { PerlinaBotMessageEvent } from '@core/types'
import type { PerlinaBotCommand } from './command'
import type { PerlinaBotCommandMatch, PerlinaBotCommandNode } from './node'
import type { PerlinaBotHandler } from '@core/event'

export class PerlinaBotCommandTreeBuilder {
    #root = new Map<string, PerlinaBotCommandNode>()
    command(plugin: string, name: string) {
        const node = this.#root.get(name)
        if (node) return new PerlinaBotCommandBuilder(node, plugin)

        const newNode = { name, plugin, subcommands: [] }
        this.#root.set(name, newNode)
        return new PerlinaBotCommandBuilder(newNode, plugin)
    }
    resolve(parts: string[]): PerlinaBotCommandMatch | undefined {
        const [name, ...rest] = parts
        if (!name) return undefined

        const root = this.#root.get(name)
        if (!root) return undefined

        let node = root
        const path = [node.name]
        for (let i = 0; i < rest.length; i++) {
            const token = rest[i]
            if (!token) break

            const child = node.subcommands.find((sub) => sub.name === token)
            if (!child) {
                if (node.subcommands.length === 0) {
                    return { node, path, args: rest.slice(i) }
                }

                return undefined
            }

            node = child
            path.push(child.name)
        }

        return { node, path, args: [] }
    }
    get commands(): readonly PerlinaBotCommandNode[] {
        return [...this.#root.values()]
    }
}
export class PerlinaBotCommandBuilder implements PerlinaBotCommand {
    constructor(
        readonly node: PerlinaBotCommandNode,
        readonly plugin: string,
    ) {}
    subcommand(name: string): PerlinaBotCommandBuilder {
        let child = this.node.subcommands.find((node) => node.name === name)
        if (!child) {
            child = {
                name,
                plugin: this.plugin,
                subcommands: [],
            }
            this.node.subcommands.push(child)
        }

        return new PerlinaBotCommandBuilder(child, this.plugin)
    }
    handler(handler: PerlinaBotHandler<PerlinaBotMessageEvent>): void {
        this.node.plugin = this.plugin
        this.node.handler = handler
    }
}
