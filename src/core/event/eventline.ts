import {
    PerlinaBotEventLineError,
    PerlinaBotEventTimeoutError,
    type PerlinaBotEvent,
    type PerlinaBotMessageSender,
} from '@core/types'
import {
    type PerlinaBotEventLineCounter,
    type PerlinaBotEventLineDropPolicy,
    type PerlinaBotEventLineOptions,
    type PerlinaBotEventLinePushResult,
    type PerlinaBotEventLineSnapshot,
    type PerlinaBotEventLineStatus,
} from './types'
import type { PerlinaBotEventProcessor } from './processor'
import { PerlinaBotEventContext } from './context'
import { eventSessionKey } from './session-key'
import type { PerlinaBotLogger } from '..'

interface PerlinaBotQueuedEvent {
    event: PerlinaBotEvent
    key: string
}

const DEFAULT_CONCURRENCY = 4
const DEFAULT_QUEUE_LIMIT = 1_000
const DEFAULT_STOP_TIMEOUT_MS = 5_000

export class PerlinaBotEventLine {
    #abort: AbortController = new AbortController()
    #queue: PerlinaBotQueuedEvent[] = []
    #busy: Set<string> = new Set()
    #wake: (() => void) | null = null
    #generation: number = 0
    #logger: PerlinaBotLogger
    #eventTimeoutMs: number = 5_000
    #concurrency: number = DEFAULT_CONCURRENCY
    #queueLimit: number = DEFAULT_QUEUE_LIMIT
    #dropPolicy: PerlinaBotEventLineDropPolicy = 'oldest'
    #stopTimeoutMs: number = DEFAULT_STOP_TIMEOUT_MS
    #processor: PerlinaBotEventProcessor
    #sender: PerlinaBotMessageSender
    #worker: Promise<void> | null = null
    #tasks: Set<Promise<void>> = new Set()
    #inFlight: number = 0
    #stopPromise: Promise<void> | null = null
    #state: PerlinaBotEventLineStatus = 'Idle'
    #counter: PerlinaBotEventLineCounter = {
        received: 0,
        processed: 0,
        processing: 0,
        failed: 0,
        cancelled: 0,
        timedOut: 0,
        dropped: 0,
    }
    get state() {
        return this.#state
    }
    get counter() {
        return { ...this.#counter }
    }
    get snapshot(): PerlinaBotEventLineSnapshot {
        return {
            state: this.#state,
            generation: this.#generation,
            counter: { ...this.#counter },
            queue: this.#queue.length,
            inFlight: this.#inFlight,
            concurrency: this.#concurrency,
            queueLimit: this.#queueLimit,
            dropPolicy: this.#dropPolicy,
        }
    }
    constructor(options: PerlinaBotEventLineOptions) {
        this.#processor = options.processor
        this.#sender = options.sender
        this.#logger = options.logger
        this.#eventTimeoutMs = options.eventTimeoutMs
        this.#concurrency = Math.max(
            1,
            Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY),
        )
        this.#queueLimit = Math.max(
            1,
            Math.floor(options.queueLimit ?? DEFAULT_QUEUE_LIMIT),
        )
        this.#dropPolicy = options.dropPolicy ?? 'oldest'
        this.#stopTimeoutMs = Math.max(
            1,
            Math.floor(options.stopTimeoutMs ?? DEFAULT_STOP_TIMEOUT_MS),
        )
    }
    start() {
        if (this.#state === 'Running') return

        if (this.#state === 'Stopping')
            throw new PerlinaBotEventLineError(`The eventline is stopping`)

        this.#state = 'Running'
        this.#generation++
        this.#abort = new AbortController()
        this.#queue = []
        this.#busy = new Set()
        this.#tasks = new Set()
        this.#inFlight = 0
        this.#counter = {
            received: 0,
            processed: 0,
            processing: 0,
            failed: 0,
            cancelled: 0,
            timedOut: 0,
            dropped: 0,
        }
        this.#worker = this.#loop(this.#generation)
    }
    push(event: PerlinaBotEvent): PerlinaBotEventLinePushResult {
        this.#counter.received++

        if (this.#state !== 'Running') {
            this.#counter.dropped++
            this.#logger.warn('EventLine 未运行，丢弃事件', {
                eventType: event.event_type,
                state: this.#state,
            })
            return {
                accepted: false,
                reason: 'Not-Running',
                dropped: 1,
                queue: this.#queue.length,
            }
        }

        let dropped = 0

        if (this.#queue.length >= this.#queueLimit) {
            if (this.#dropPolicy === 'newest') {
                this.#counter.dropped++
                this.#logger.warn('事件队列已满，丢弃新事件', {
                    eventType: event.event_type,
                    queueLimit: this.#queueLimit,
                })
                return {
                    accepted: false,
                    reason: 'Queue-Full',
                    dropped: 1,
                    queue: this.#queue.length,
                }
            }

            const removed = this.#queue.shift()
            if (removed !== undefined) {
                dropped = 1
                this.#counter.dropped++
                this.#logger.warn('事件队列已满，丢弃最旧事件', {
                    eventType: removed.event.event_type,
                    session: removed.key,
                    queueLimit: this.#queueLimit,
                })
            }
        }

        const key = eventSessionKey(event)
        this.#queue.push({ event, key })
        this.#wake?.()
        return { accepted: true, dropped, queue: this.#queue.length }
    }
    #canDispatch() {
        return (
            this.#state === 'Running' &&
            this.#inFlight < this.#concurrency &&
            this.#queue.some((item) => !this.#busy.has(item.key))
        )
    }
    async #loop(generation: number) {
        while (generation === this.#generation) {
            if (!this.#canDispatch()) {
                if (this.#state !== 'Running') break

                await this.#wait()
                this.#wake = null
                continue
            }

            const index = this.#queue.findIndex(
                (item) => !this.#busy.has(item.key),
            )
            if (index < 0) continue

            const item = this.#queue.splice(index, 1)[0]
            if (item === undefined) continue

            this.#busy.add(item.key)
            this.#inFlight++

            const task = this.#run(item, generation)
            this.#tasks.add(task)
            void task.finally(() => {
                this.#tasks.delete(task)
            })
        }
    }
    async #run(item: PerlinaBotQueuedEvent, generation: number) {
        try {
            await this.#solve(item)
        } catch (error) {
            this.#logger.error(
                '事件处理失败',
                {
                    generation,
                    eventType: item.event.event_type,
                    platform: `${item.event.platform.type}:${item.event.platform.name}`,
                    session: item.key,
                },
                error,
            )
        } finally {
            if (generation === this.#generation) {
                this.#busy.delete(item.key)
                this.#inFlight--
            }

            this.#wake?.()
        }
    }
    async #solve(item: PerlinaBotQueuedEvent) {
        const { event, key: session } = item
        const counter = this.#counter
        const abort = this.#abort
        const controller = new AbortController()
        const onAbort = () => controller.abort(abort.signal.reason)
        abort.signal.addEventListener('abort', onAbort, { once: true })

        const context = new PerlinaBotEventContext(
            event,
            controller.signal,
            this.#sender,
        )
        counter.processing++

        let timer: ReturnType<typeof setTimeout> | null = null
        let timedOut = false

        // then 包一层，让同步异常也变成 rejection
        const work = Promise.resolve().then(() =>
            this.#processor.process(event, context),
        )
        // 超时/取消后 work 可能才结束，兜底避免 unhandledRejection
        void work.catch(() => {})

        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
                timedOut = true
                const reason = new PerlinaBotEventTimeoutError(
                    'Event processing timed out',
                )
                controller.abort(reason)
                reject(reason)
            }, this.#eventTimeoutMs)
        })

        let stopListener: (() => void) | null = null
        const stopped = new Promise<never>((_, reject) => {
            stopListener = () => reject(abort.signal.reason)
            if (abort.signal.aborted) {
                stopListener()
            } else {
                abort.signal.addEventListener('abort', stopListener, {
                    once: true,
                })
            }
        })

        try {
            await Promise.race([work, timeout, stopped])
            counter.processed++
        } catch (error) {
            if (timedOut) {
                counter.timedOut++
                this.#logger.warn('事件处理超时', {
                    eventType: event.event_type,
                    session,
                    timeoutMs: this.#eventTimeoutMs,
                })
            } else if (abort.signal.aborted) {
                counter.cancelled++
            } else {
                counter.failed++
                throw new PerlinaBotEventLineError('Event processing failed', {
                    cause: error,
                })
            }
        } finally {
            if (timer !== null) clearTimeout(timer)

            if (stopListener !== null) {
                abort.signal.removeEventListener('abort', stopListener)
            }

            abort.signal.removeEventListener('abort', onAbort)
            counter.processing--
        }
    }
    #wait() {
        return new Promise<void>((resolve) => {
            this.#wake = resolve
            if (this.#canDispatch() || this.#state !== 'Running') {
                this.#wake = null
                resolve()
            }
        })
    }
    async #stop() {
        if (this.#state === 'Idle' || this.#state === 'Stopped') {
            this.#state = 'Stopped'
            return
        }

        this.#state = 'Stopping'
        const discarded = this.#queue.length
        this.#queue.length = 0
        this.#counter.dropped += discarded
        this.#wake?.()
        this.#wake = null
        this.#abort.abort(new Error('EventLine Stopped'))

        await this.#settle(this.#worker, '等待事件调度超时，强制停止')
        this.#worker = null

        if (this.#tasks.size > 0) {
            await this.#settle(
                Promise.allSettled([...this.#tasks]),
                '等待事件处理超时，强制停止',
            )
        }

        this.#busy.clear()
        this.#inFlight = 0
        this.#state = 'Stopped'
    }
    async #settle(work: Promise<unknown> | null, message: string) {
        if (work === null) return

        let timer: ReturnType<typeof setTimeout> | null = null
        let timedOut = false
        await Promise.race([
            work.catch(() => {}),
            new Promise<void>((resolve) => {
                timer = setTimeout(() => {
                    timedOut = true
                    resolve()
                }, this.#stopTimeoutMs)
            }),
        ])
        if (timer !== null) clearTimeout(timer)

        if (timedOut) {
            this.#logger.warn(message, { timeoutMs: this.#stopTimeoutMs })
        }
    }
    stop() {
        if (this.#stopPromise !== null) return this.#stopPromise

        this.#stopPromise = this.#stop().finally(() => {
            this.#stopPromise = null
        })
        return this.#stopPromise
    }
}
