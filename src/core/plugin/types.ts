import type { PerlinaBotPluginContext } from './context'
import type { PerlinaBotHandler } from '@core/event'
import type { PerlinaBotEvent } from '@core/types'
import z from 'zod'

export type { PerlinaBotAdapter, PerlinaBotEmit } from '@core/adapter/types'

export interface PerlinaBotPlugin {
    name: string
    apply: PerlinaBotPluginApply
    schema?: z.ZodType
    reserved: boolean
}

export type PerlinaBotPluginApply = (
    ctx: PerlinaBotPluginContext,
    config: unknown,
) => void | Promise<void>
export interface PerlinaBotMiddleware<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> {
    plugin: string
    handler: PerlinaBotHandler<TEvent>
}
export type PerlinaBotPluginDispose = () => void | Promise<void>
