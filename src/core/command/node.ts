import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotMessageEvent } from '@core/types'

export interface PerlinaBotCommandNode {
    name: string
    plugin: string
    handler?: PerlinaBotHandler<PerlinaBotMessageEvent>
    subcommands: PerlinaBotCommandNode[]
}

export interface PerlinaBotCommandMatch {
    node: PerlinaBotCommandNode
    path: string[]
    args: string[]
}
