import { normalizeToString } from '@core/helpers'
import type { PerlinaBotPluginContext } from '@core/plugin/context'
import { createInterface } from 'node:readline'

export const name = 'Console-Adapter'
export function apply(ctx: PerlinaBotPluginContext) {
    ctx.adapter({
        platform: {
            type: 'Console',
            name: ctx.name,
        },
        start(emit) {
            const stdio = createInterface({
                input: process.stdin,
                output: process.stdout,
            })
            stdio.on('line', async (line) => {
                if (!line.trim()) return

                await emit({
                    event_type: 'Message',
                    message_type: 'Private',
                    message_id: String(Date.now()),
                    time: Date.now(),
                    sender: {
                        user_id: 'console',
                    },
                    message: [
                        {
                            type: 'text',
                            text: line.trim(),
                        },
                    ],
                    direction: 'Incoming',
                    self_id: 'console',
                    platform: this.platform,
                })
            })
            return () => stdio.close()
        },
        async send(message) {
            const text = normalizeToString(message)
            process.stdout.write(text + '\n')
            return { message_id: String(Date.now()), time: Date.now() }
        },
    })
}
