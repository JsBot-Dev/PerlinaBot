import type { PerlinaBotMessageSender } from '@core/types'
import type { PerlinaBotEventProcessor } from './processor'
import type { PerlinaBotLogger } from '..'

export type PerlinaBotEventLineStatus =
    'Running' | 'Stopping' | 'Stopped' | 'Idle'
export interface PerlinaBotEventLineOptions {
    processor: PerlinaBotEventProcessor
    sender: PerlinaBotMessageSender
    logger: PerlinaBotLogger
    eventTimeoutMs?: number
}
export interface PerlinaBotEventLineCounter {
    received: number
    processed: number
    dropped: number
    processing: number
    failed: number
    cancelled: number
}
