import {
    PerlinaBotSendError,
    type PerlinaBotMessageSegment,
    type PerlinaBotMessageTarget,
    type PerlinaBotPlatform,
    type PerlinaBotSendResult,
} from '@core/types'
import type {
    PerlinaBotAdapter,
    PerlinaBotAdapterRegistrar,
    PerlinaBotEmit,
} from './types'
import type { PerlinaBotLogger } from '@core/logger'
import { guard } from '@core/helpers'

interface PerlinaBotAdapterRegistration {
    plugin: string
    key: string
    adapter: PerlinaBotAdapter
}

interface PerlinaBotRunningAdapter extends PerlinaBotAdapterRegistration {
    dispose?: (() => void) | undefined
}

export function platformKey(platform: PerlinaBotPlatform): string {
    return `${platform.type}:${platform.name}`
}

export class PerlinaBotAdapterRegistry implements PerlinaBotAdapterRegistrar {
    readonly #registered = new Map<string, PerlinaBotAdapterRegistration>()
    readonly #running = new Map<string, PerlinaBotRunningAdapter>()
    readonly #logger: PerlinaBotLogger
    constructor(logger: PerlinaBotLogger) {
        this.#logger = logger
    }
    register(plugin: string, adapter: PerlinaBotAdapter): boolean {
        const key = platformKey(adapter.platform)
        const existing = this.#registered.get(key)
        if (existing) {
            this.#logger.warn('适配器已注册，跳过', {
                plugin,
                owner: existing.plugin,
                platform: key,
            })
            return false
        }

        this.#registered.set(key, { plugin, key, adapter })
        return true
    }
    async start(emit: PerlinaBotEmit): Promise<string[]> {
        const started: string[] = []
        for (const [key, entry] of this.#registered) {
            if (this.#running.has(key)) continue

            try {
                const dispose = await guard(
                    {
                        scope: 'Adapter-Start',
                        plugin: entry.plugin,
                        platform: key,
                    },
                    () => entry.adapter.start(emit),
                )
                this.#running.set(key, { ...entry, dispose })
                started.push(key)
            } catch (error) {
                this.#logger.error(
                    '适配器启动失败',
                    { plugin: entry.plugin, platform: key },
                    error,
                )
            }
        }

        return started
    }
    async stop(): Promise<void> {
        const entries = [...this.#running.values()].reverse()
        this.#running.clear()
        for (const entry of entries) {
            try {
                await guard(
                    {
                        scope: 'Adapter-Clean',
                        plugin: entry.plugin,
                        platform: entry.key,
                    },
                    () => entry.dispose?.(),
                )
            } catch (error) {
                this.#logger.error(
                    '适配器清理失败',
                    { plugin: entry.plugin, platform: entry.key },
                    error,
                )
            }
        }
    }
    async send(
        message: PerlinaBotMessageSegment[],
        target: PerlinaBotMessageTarget,
    ): Promise<PerlinaBotSendResult> {
        const key = platformKey(target.platform)
        const entry = this.#running.get(key)
        if (!entry) {
            this.#logger.error('未找到可用的适配器', { platform: key })
            throw new PerlinaBotSendError(`未找到平台 ${key} 的适配器`)
        }

        const result = await guard(
            {
                scope: 'Adapter-Send',
                plugin: entry.plugin,
                platform: key,
            },
            () => entry.adapter.send(message, target),
        )
        return result
    }
    get size(): number {
        return this.#running.size
    }
    get registeredCount(): number {
        return this.#registered.size
    }
    get snapshot() {
        return {
            registered: this.#registered.size,
            running: [...this.#running.keys()],
        }
    }
}
