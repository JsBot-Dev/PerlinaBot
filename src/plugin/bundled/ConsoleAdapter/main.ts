import type { PerlinaBotPluginContextInter } from '@core/plugin/context'
import { normalizeToString } from '@core/helpers'
import { createInterface } from 'node:readline'

export function apply(ctx: PerlinaBotPluginContextInter) {
    const stdio = createInterface({
        input: process.stdin,
        output: process.stdout,
    })
    ctx.adapter({
        platform: {
            type: 'Console',
            name: ctx.id,
        },
        start(emit) {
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
            stdio.write(text)
            return { message_id: String(Date.now()), time: Date.now() }
        },
    })
}
