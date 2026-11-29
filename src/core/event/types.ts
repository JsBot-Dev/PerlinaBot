import type { PerlinaBotMessageSender } from '@core/types'
import type { PerlinaBotEventProcessor } from './processor'
import type { PerlinaBotLogger } from '..'

export type PerlinaBotEventLineStatus =
    'Running' | 'Stopping' | 'Stopped' | 'Idle'
export type PerlinaBotEventLineDropPolicy = 'oldest' | 'newest'
export interface PerlinaBotEventLineOptions {
    processor: PerlinaBotEventProcessor
    sender: PerlinaBotMessageSender
    logger: PerlinaBotLogger
    eventTimeoutMs: number
    /** 全局并发上限，默认 4。 */
    concurrency?: number
    /** 队列上限（不含正在处理的事件），默认 1000。 */
    queueLimit?: number
    /** 队列满时的丢弃策略，默认丢弃最旧的事件。 */
    dropPolicy?: PerlinaBotEventLineDropPolicy
    /** 停止时等待调度器与 in-flight 事件的上限，默认 5000ms。 */
    stopTimeoutMs?: number
}
export interface PerlinaBotEventLineCounter {
    received: number
    processed: number
    failed: number
    cancelled: number
    timedOut: number
    dropped: number
    processing: number
}
export interface PerlinaBotEventLineSnapshot {
    state: PerlinaBotEventLineStatus
    generation: number
    counter: PerlinaBotEventLineCounter
    queue: number
    inFlight: number
    concurrency: number
    queueLimit: number
    dropPolicy: PerlinaBotEventLineDropPolicy
}
export interface PerlinaBotEventLinePushResult {
    accepted: boolean
    reason?: 'Not-Running' | 'Queue-Full'
    /** 本次入队导致被丢弃的事件数（0 或 1）。 */
    dropped: number
    queue: number
}
