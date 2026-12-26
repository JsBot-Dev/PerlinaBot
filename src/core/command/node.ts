import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotMessageEvent } from '@core/types'

export interface PerlinaBotCommandNode {
    name: string
    plugin: string
    handler?: PerlinaBotHandler<PerlinaBotMessageEvent>
    conflicts?: string[]
    subcommands: PerlinaBotCommandNode[]
}

export interface PerlinaBotCommandMatch {
    node: PerlinaBotCommandNode
    path: string[]
    args: string[]
}
