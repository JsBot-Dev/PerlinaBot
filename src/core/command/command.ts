import type { PerlinaBotMessageEvent } from '@core/types'
import type { PerlinaBotCommandBuilder } from './builder'
import type { PerlinaBotHandler } from '@core/event'

export interface PerlinaBotCommand {
    subcommand(name: string): PerlinaBotCommandBuilder
    handler(handler: PerlinaBotHandler<PerlinaBotMessageEvent>): void
}
