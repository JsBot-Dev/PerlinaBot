import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotLogger } from '@core/logger'
import type { PerlinaBotPlugin } from '@core/plugin/types'

export interface PerlinaBotKernelOptions {
    config: Readonly<PerlinaBotBasicConfig>
    plugins: PerlinaBotPlugin[]
    logger: PerlinaBotLogger
}
