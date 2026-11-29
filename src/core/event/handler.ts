import type { PerlinaBotEvent } from '@core/types'
import type { PerlinaBotEventContext } from './context'

export type PerlinaBotHandler<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> = (
    event: TEvent,
    context: PerlinaBotEventContext<TEvent>,
) => void | Promise<void>

export type PerlinaBotListener<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> = (event: TEvent) => void | Promise<void>
