import { PerlinaBotPluginRegistrationBatch } from './batch'
import type { PerlinaBotPlugin, PerlinaBotPluginDispose } from './types'
import type { PerlinaBotAdapterRegistrar } from '@core/adapter/types'
import { pluginConfigLoader } from '@core/config'
import type { PerlinaBotEventDispatcher } from '@core/event/dispatcher'
import { guard } from '@core/helpers'
import type { PerlinaBotLogger } from '@core/logger'

interface PerlinaBotActivePlugin {
    name: string
    disposers: readonly PerlinaBotPluginDispose[]
}

export class PerlinaBotPluginManager {
    readonly #active: PerlinaBotActivePlugin[] = []
    #setup?: Promise<void>

    constructor(
        private readonly logger: PerlinaBotLogger,
        private readonly dispatcher: PerlinaBotEventDispatcher,
        private readonly adapters: PerlinaBotAdapterRegistrar,
    ) {}

    setup(plugins: readonly PerlinaBotPlugin[]): Promise<void> {
        return (this.#setup ??= this.#setupPlugins(plugins))
    }

    async #setupPlugins(plugins: readonly PerlinaBotPlugin[]): Promise<void> {
        const batches: PerlinaBotPluginRegistrationBatch[] = []
        for (const plugin of plugins) {
            const { name } = plugin
            const batch = new PerlinaBotPluginRegistrationBatch(
                name,
                this.logger,
            )
            try {
                const config = await pluginConfigLoader(name, plugin.schema)
                await guard({ scope: 'Plugin-Setup', plugin: name }, () =>
                    plugin.apply(batch.context, config),
                )
            } catch (error) {
                batch.close()
                this.logger.error('插件初始化失败', { plugin: name }, error)
                await this.#dispose(name, batch.disposers)
                continue
            }

            batch.close()
            batches.push(batch)
        }

        // 提交可能中途失败，启动回滚必须覆盖所有已初始化的插件。
        for (const { name, disposers } of batches) {
            this.#active.push({ name, disposers })
        }
        const roots = batches.flatMap((batch) => batch.commands)
        this.dispatcher.commitCommands(roots)
        for (const batch of batches) {
            this.#commit(batch)
        }
    }

    #commit(batch: PerlinaBotPluginRegistrationBatch): void {
        for (const handler of batch.middlewares) {
            this.dispatcher.middleware(batch.name, handler)
        }
        for (const notify of batch.subscriptions) {
            this.dispatcher.on(notify)
        }
        for (const adapter of batch.adapters) {
            this.adapters.register(batch.name, adapter)
        }
    }

    async stop(): Promise<void> {
        let plugin: PerlinaBotActivePlugin | undefined
        while ((plugin = this.#active.pop()) !== undefined) {
            await this.#dispose(plugin.name, plugin.disposers)
        }
    }

    async #dispose(
        name: string,
        disposers: readonly PerlinaBotPluginDispose[],
    ): Promise<void> {
        for (let i = disposers.length - 1; i >= 0; i--) {
            try {
                await disposers[i]!()
            } catch (error) {
                this.logger.error('插件清理失败', { plugin: name }, error)
            }
        }
    }

    get size(): number {
        return this.#active.length
    }
}
