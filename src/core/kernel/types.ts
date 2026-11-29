import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotEventProcessor } from '@core/event/processor'
import type { PerlinaBotMessageSender } from '@core/types'
import type { PerlinaBotLogger } from '..'

export interface PerlinaBotKernelOptions {
    config: Readonly<PerlinaBotBasicConfig>
    logger: PerlinaBotLogger
    sender: PerlinaBotMessageSender
    processor: PerlinaBotEventProcessor
    eventTimeoutMs: number
}
