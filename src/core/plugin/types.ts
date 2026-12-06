import z from 'zod'
import type { PerlinaBotPluginContext } from './context'
import type { PerlinaBotEvent } from '@core/types'
import type { PerlinaBotHandler } from '@core/event'

export type { PerlinaBotAdapter, PerlinaBotEmit } from '@core/adapter/types'

export const PerlinaBotPluginMetaSchema = z.object({
    Name: z.string(),
    MaxInstance: z.number().int().min(1).optional(),
    Export: z.string().optional().default('apply'),
})
export type PerlinaBotPluginMeta = z.infer<typeof PerlinaBotPluginMetaSchema>
export interface PerlinaBotLoadedPlugin {
    name: string
    id: string
    plugin: PerlinaBotPlugin
    config: unknown
}
export type PerlinaBotPlugin = (
    ctx: PerlinaBotPluginContext,
    config: unknown,
) => void | Promise<void>
export type PerlinaBotPluginType = 'Bundled-Plugin' | 'External-Plugin'

export interface PerlinaBotMiddleware<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> {
    plugin: string
    handler: PerlinaBotHandler<TEvent>
}
