import type { PerlinaBotEventContext } from './context'
import type { PerlinaBotEvent, PerlinaBotEventType } from '@core/types'

export type PerlinaBotHandler<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> = (context: PerlinaBotEventContext<TEvent>) => void | Promise<void>

export interface PerlinaBotNotify {
    handler: PerlinaBotHandler
    event_type: PerlinaBotEventType | 'All-Event'
    plugin: string
}
