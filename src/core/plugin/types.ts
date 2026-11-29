import z from 'zod'
import type { PerlinaBotPluginContextInter } from './context'
import type {
    PerlinaBotEvent,
    PerlinaBotMessageSegment,
    PerlinaBotMessageTarget,
    PerlinaBotPlatform,
    PerlinaBotSendResult,
} from '@core/types'
import type { PerlinaBotHandler } from '@core/event'

export const PerlinaBotPluginMetaSchema = z.object({
    Name: z.string(),
    MaxInstance: z.number().optional(),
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
    ctx: PerlinaBotPluginContextInter,
    config: unknown,
) => void | Promise<void>
export type PerlinaBotPluginType = 'Bundled-Plugin' | 'External-Plugin'
export type PerlinaBotEmit = (event: PerlinaBotEvent) => void | Promise<void>
export interface PerlinaBotAdapter {
    platform: PerlinaBotPlatform
    start(emit: PerlinaBotEmit): (() => void) | Promise<() => void> | undefined
    send(
        message: PerlinaBotMessageSegment[],
        target: PerlinaBotMessageTarget,
    ): Promise<PerlinaBotSendResult>
}
export interface PerlinaBotMiddleware<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> {
    plugin: string
    handler: PerlinaBotHandler<TEvent>
}
