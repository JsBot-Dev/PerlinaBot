import {
    PerlinaBotEventLineError,
    type PerlinaBotEvent,
    type PerlinaBotMessageSender,
} from '@core/types'
import {
    type PerlinaBotEventLineCounter,
    type PerlinaBotEventLineOptions,
    type PerlinaBotEventLineStatus,
} from './types'
import type { PerlinaBotEventProcessor } from './processor'
import { PerlinaBotEventContext } from './context'
import type { PerlinaBotLogger } from '..'

export class PerlinaBotEventLine {
    #abort: AbortController = new AbortController()
    #queue: PerlinaBotEvent[] = []
    #wake: (() => void) | null = null
    #generation: number = 0
    #logger: PerlinaBotLogger
    #eventTimeoutMs: number = 5_000
    #processor: PerlinaBotEventProcessor
    #sender: PerlinaBotMessageSender
    #worker: Promise<void> | null = null
    #stopPromise: Promise<void> | null = null
    #state: PerlinaBotEventLineStatus = 'Idle'
    #counter: PerlinaBotEventLineCounter = {
        received: 0,
        processed: 0,
        processing: 0,
        failed: 0,
        cancelled: 0,
        dropped: 0,
    }
    get state() {
        return this.#state
    }
    get counter() {
        return { ...this.#counter }
    }
    constructor(options: PerlinaBotEventLineOptions) {
        this.#processor = options.processor
        this.#sender = options.sender
        this.#logger = options.logger
        this.#eventTimeoutMs = options.eventTimeoutMs ?? 5_000
    }
    start() {
        if (this.#state === 'Running') {
            this.#logger.debug('EventLine 已在运行')
            return
        }

        if (this.#state === 'Stopping')
            throw new PerlinaBotEventLineError(`The eventline is stopping`)

        this.#state = 'Running'
        this.#generation++
        this.#abort = new AbortController()
        this.#queue = []
        this.#counter = {
            received: 0,
            processed: 0,
            processing: 0,
            failed: 0,
            cancelled: 0,
            dropped: 0,
        }
        this.#logger.info('EventLine 启动', {
            timeoutMs: this.#eventTimeoutMs,
        })
        this.#worker = this.#loop(this.#generation)
    }
    push(event: PerlinaBotEvent) {
        if (this.#state !== 'Running') {
            this.#counter.dropped++
            this.#logger.warn('EventLine 未运行，丢弃事件', {
                eventType: event.event_type,
                state: this.#state,
            })
            return false
        }

        this.#queue.push(event)
        this.#counter.received++
        this.#logger.debug('事件入队', {
            eventType: event.event_type,
            queue: this.#queue.length,
        })
        this.#wake?.()
        return true
    }
    async #loop(generation: number) {
        while (true) {
            if (generation !== this.#generation) break

            const event = this.#queue.shift()
            if (event !== undefined) {
                try {
                    await this.#solve(event)
                } catch (error) {
                    this.#logger.error(
                        '事件处理失败',
                        {
                            eventType: event.event_type,
                            platform: `${event.platform.type}:${event.platform.name}`,
                        },
                        error,
                    )
                }

                continue
            }

            if (this.#state !== 'Running') break

            await this.#wait()
            this.#wake = null
        }
    }
    async #solve(event: PerlinaBotEvent) {
        const counter = this.#counter
        const abort = this.#abort
        const controller = new AbortController()
        const onAbort = () => controller.abort(abort.signal.reason)
        abort.signal.addEventListener('abort', onAbort, { once: true })
        const timer = setTimeout(() => {
            this.#logger.warn('事件处理超时', {
                eventType: event.event_type,
                timeoutMs: this.#eventTimeoutMs,
            })
            controller.abort(new Error(`Event Time Out`))
        }, this.#eventTimeoutMs)
        const context = new PerlinaBotEventContext(
            event,
            controller.signal,
            this.#sender,
        )
        counter.processing++
        const startedAt = Date.now()
        this.#logger.debug('事件处理开始', {
            eventType: event.event_type,
            processing: counter.processing,
        })
        try {
            await this.#processor.process(event, context)
            counter.processed++
            this.#logger.debug('事件处理完成', {
                eventType: event.event_type,
                durationMs: Date.now() - startedAt,
            })
        } catch (error) {
            if (controller.signal.aborted && abort.signal.aborted) {
                counter.cancelled++
                this.#logger.debug('事件处理取消', {
                    eventType: event.event_type,
                })
                return
            }

            counter.failed++

            throw new PerlinaBotEventLineError('Event processing failed', {
                cause: error,
            })
        } finally {
            clearTimeout(timer)
            counter.processing--
            abort.signal.removeEventListener('abort', onAbort)
        }
    }
    #wait() {
        return new Promise<void>((resolve) => {
            this.#wake = resolve
            if (this.#queue.length > 0 || this.#state !== 'Running') {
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
        this.#logger.info('EventLine 停止', {
            discarded,
            processing: this.#counter.processing,
        })
        this.#wake?.()
        this.#wake = null
        this.#abort.abort(new Error('EventLine Stopped'))
        const worker = this.#worker
        if (worker !== null) {
            let timer: ReturnType<typeof setTimeout> | null = null
            let timedOut = false
            await Promise.race([
                worker.catch(() => {}),
                new Promise<void>((resolve) => {
                    timer = setTimeout(() => {
                        timedOut = true
                        resolve()
                    }, 5_000)
                }),
            ])
            if (timer !== null) clearTimeout(timer)

            if (timedOut) {
                this.#logger.warn('等待事件处理超时，强制停止', {
                    timeoutMs: 5_000,
                })
            }
        }

        this.#worker = null
        this.#state = 'Stopped'
        this.#logger.info('EventLine 已停止', { counter: this.counter })
    }
    stop() {
        if (this.#stopPromise !== null) return this.#stopPromise

        this.#stopPromise = this.#stop().finally(() => {
            this.#stopPromise = null
        })
        return this.#stopPromise
    }
}
