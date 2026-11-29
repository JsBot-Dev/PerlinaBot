import type { PerlinaBotEvent } from '@core/types'
import type { PerlinaBotEventContext } from './context'
import type { PerlinaBotListener } from './handler'

export abstract class PerlinaBotEventProcessor {
    abstract onEvent(handler: PerlinaBotListener): () => void
    abstract process(
        event: PerlinaBotEvent,
        context: PerlinaBotEventContext,
    ): void | Promise<void>
}
