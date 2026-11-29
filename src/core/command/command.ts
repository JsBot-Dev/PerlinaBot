import type { PerlinaBotMessageEvent } from '@core/types'
import type { PerlinaBotCommandBuilder } from './builder'
import type { PerlinaBotHandler } from '@core/event'

export interface PerlinaBotCommand {
    subcommand(plugin: string, name: string): PerlinaBotCommandBuilder
    handler(handler: PerlinaBotHandler<PerlinaBotMessageEvent>): void
}
