import type { PerlinaBotKernelOptions } from './types'
import { type PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotLogger } from '@core/logger'
import { PerlinaBotPluginHost } from '@core/plugin'

export type PerlinaBotKernelState =
    'Created' | 'Setup' | 'Running' | 'Stopping' | 'Stopped'

export class PerlinaBotKernel {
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
    }
    async start() {
        if (this.#state === 'Running') {
            this.#logger.warn('Kernel 已在运行')
            return
        }

        if (this.#state === 'Stopping' || this.#state === 'Stopped') {
            throw new Error('Kernel 正在停止或已停止，无法启动')
        }

        try {
            await this.#host.setup()
            this.#state = 'Setup'
            await this.#host.start()
            this.#state = 'Running'
        } catch (error) {
            this.#logger.error('Kernel 启动失败，开始回滚', error)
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
    get summary() {
        return this.#host.summary
    }
}
