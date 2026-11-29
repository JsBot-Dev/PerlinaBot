import { type PerlinaBotBasicConfig } from '@core/config'
import { PerlinaBotEventLine } from '@core/event'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotKernelOptions } from './types'

export class PerlinaBotKernel {
    #eventLine: PerlinaBotEventLine
    #config: Readonly<PerlinaBotBasicConfig>
    #logger: PerlinaBotLogger
    constructor(options: PerlinaBotKernelOptions) {
        this.#config = options.config
        this.#logger = options.logger.child('Kernel')
        this.#eventLine = new PerlinaBotEventLine({
            processor: options.processor,
            sender: options.sender,
            logger: options.logger.child('EventLine'),
            eventTimeoutMs: options.eventTimeoutMs,
            concurrency: this.#config.eventline.concurrency,
            queueLimit: this.#config.eventline.queueLimit,
            dropPolicy: this.#config.eventline.dropPolicy,
        })
    }
    start() {
        this.#logger.debug('Kernel 启动')
        this.#eventLine.start()
    }
    async stop() {
        this.#logger.debug('Kernel 停止')
        await this.#eventLine.stop()
    }
    get config() {
        return { ...this.#config }
    }
    get eventLine() {
        return this.#eventLine
    }
}
