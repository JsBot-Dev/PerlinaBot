import type { PerlinaBotCommandBuilder } from './builder'
import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotMessageEvent } from '@core/types'

export interface PerlinaBotCommand {
    subcommand(name: string): PerlinaBotCommandBuilder
    handler(handler: PerlinaBotHandler<PerlinaBotMessageEvent>): void
}
