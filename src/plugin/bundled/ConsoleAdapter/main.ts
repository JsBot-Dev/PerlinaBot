import type { PerlinaBotPluginContextInter } from '@core/plugin/context'
import { normalizeToString } from '@core/helpers'
import { createInterface } from 'node:readline'

export function apply(ctx: PerlinaBotPluginContextInter) {
    ctx.adapter({
        platform: {
            type: 'Console',
            name: ctx.id,
        },
        start(emit) {
            const stdio = createInterface({
                input: process.stdin,
                output: process.stdout,
            })
            // stdio.setPrompt('PerlinaBot-Console$ ')
            // stdio.prompt()
            stdio.on('line', async (line) => {
                // stdio.prompt()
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
                // stdio.prompt()
            })
            return () => stdio.close()
        },
        async send(message) {
            console.log(normalizeToString(message))
            return { message_id: String(Date.now()), time: Date.now() }
        },
    })
}
