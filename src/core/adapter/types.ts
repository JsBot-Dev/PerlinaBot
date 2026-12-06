import type {
    PerlinaBotEvent,
    PerlinaBotMessageSegment,
    PerlinaBotMessageTarget,
    PerlinaBotPlatform,
    PerlinaBotSendResult,
} from '@core/types'

export type PerlinaBotEmit = (event: PerlinaBotEvent) => void | Promise<void>

export interface PerlinaBotAdapter {
    platform: PerlinaBotPlatform
    start(emit: PerlinaBotEmit): (() => void) | Promise<() => void> | undefined
    send(
        message: PerlinaBotMessageSegment[],
        target: PerlinaBotMessageTarget,
    ): Promise<PerlinaBotSendResult>
}

export interface PerlinaBotAdapterRegistrar {
    register(plugin: string, adapter: PerlinaBotAdapter): boolean
}
