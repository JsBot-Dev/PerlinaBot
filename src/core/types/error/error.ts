import type { PerlinaBotEventType } from '../events'

export class PerlinaBotError extends Error {
    constructor(message?: string, options?: ErrorOptions) {
        super(message, options)
        this.name = new.target.name
    }
}
export class PerlinaBotEventLineError extends PerlinaBotError {}
export class PerlinaBotEventTimeoutError extends PerlinaBotEventLineError {}
export class PerlinaBotReadError extends PerlinaBotError {}
export class PerlinaBotSendError extends PerlinaBotError {}
export class PerlinaBotBoundaryError extends PerlinaBotError {
    constructor(
        message: string,
        readonly context: PerlinaBotErrorContext,
        options?: ErrorOptions,
    ) {
        super(message, options)
    }
}
export type PerlinaBotErrorScope =
    | 'EventLine'
    | 'Middleware'
    | 'Command'
    | 'Notify'
    | 'Plugin-Setup'
    | 'Plugin-Clean'
    | 'Adapter-Start'
    | 'Adapter-Send'
    | 'Adapter-Emit'
    | 'Adapter-Clean'
export interface PerlinaBotErrorContext {
    scope: PerlinaBotErrorScope
    plugin?: string | undefined
    command?: string | undefined
    eventType?: PerlinaBotEventType | undefined
    platform?: string | undefined
    messageId?: string | undefined
}
