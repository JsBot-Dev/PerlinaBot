import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotLoadedPlugin } from '@core/plugin/types'
import type { PerlinaBotLogger } from '@core/logger'

export interface PerlinaBotKernelOptions {
    config: Readonly<PerlinaBotBasicConfig>
    plugins: PerlinaBotLoadedPlugin[]
    logger: PerlinaBotLogger
}
