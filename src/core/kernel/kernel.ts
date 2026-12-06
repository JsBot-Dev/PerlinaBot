import { type PerlinaBotBasicConfig } from '@core/config'
import { PerlinaBotEventLine } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotKernelOptions } from './types'
import { PerlinaBotPluginHost } from '@core/plugin'

export type PerlinaBotKernelState =
    'Created' | 'Setup' | 'Running' | 'Stopping' | 'Stopped'

export class PerlinaBotKernel {
    #eventLine: PerlinaBotEventLine
    #config: Readonly<PerlinaBotBasicConfig>
    #host: PerlinaBotPluginHost
    #logger: PerlinaBotLogger
    #state: PerlinaBotKernelState = 'Created'
    constructor(options: PerlinaBotKernelOptions) {
        this.#config = options.config
        this.#logger = options.logger.child('Kernel')
        this.#host = new PerlinaBotPluginHost(
            options.plugins,
            this.#config,
            this.#logger.child('PluginHost'),
        )
        this.#eventLine = new PerlinaBotEventLine({
            processor: this.#host,
            sender: this.#host,
            logger: options.logger.child('EventLine'),
            eventTimeoutMs: this.#config.eventline.timeoutMs,
            concurrency: this.#config.eventline.concurrency,
            queueLimit: this.#config.eventline.queueLimit,
            dropPolicy: this.#config.eventline.dropPolicy,
        })
        // 只订阅一次，避免 restart 时重复入队
        this.#host.onEvent((event) => {
            this.#eventLine.push(event)
        })
    }
    async start() {
        if (this.#state === 'Running') {
            this.#logger.warn('Kernel 已在运行')
            return
        }

        if (this.#state === 'Stopping') {
            throw new Error('Kernel 正在停止，无法启动')
        }

        try {
            await this.#host.setup()
            this.#state = 'Setup'
            this.#eventLine.start()
            await this.#host.start()
            this.#state = 'Running'
        } catch (error) {
            this.#logger.error('Kernel 启动失败，开始回滚', error)
            await this.#eventLine.stop().catch(() => {})
            await this.#host.stop().catch(() => {})
            this.#state = 'Stopped'
            throw error
        }
    }
    async stop() {
        if (this.#state === 'Stopped' || this.#state === 'Created') {
            this.#state = 'Stopped'
            return
        }

        if (this.#state === 'Stopping') return

        this.#state = 'Stopping'
        try {
            await this.#eventLine.stop()
            await this.#host.stop()
        } finally {
            this.#state = 'Stopped'
        }
    }
    get state() {
        return this.#state
    }
    get config() {
        return { ...this.#config }
    }
    get eventLine() {
        return this.#eventLine
    }
    get summary() {
        return this.#host.summary
    }
}
