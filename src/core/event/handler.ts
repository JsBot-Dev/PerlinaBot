import type { PerlinaBotEvent, PerlinaBotEventType } from '@core/types'
import type { PerlinaBotEventContext } from './context'

export type PerlinaBotHandler<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> = (context: PerlinaBotEventContext<TEvent>) => void | Promise<void>

export interface PerlinaBotNotify {
    handler: PerlinaBotHandler
    event_type: PerlinaBotEventType | 'All-Event'
    plugin: string
}
export type PerlinaBotListener<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> = (event: TEvent) => void | Promise<void>
