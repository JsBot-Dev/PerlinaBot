import type { PerlinaBotCommandMatch } from '@core/command'
import type {
    PerlinaBotEvent,
    PerlinaBotMessageSender,
    PerlinaBotMessageTarget,
    PerlinaBotOutgoingMessage,
} from '@core/types'
import { PerlinaBotSendError } from '@core/types'

export class PerlinaBotEventContext<
    TEvent extends PerlinaBotEvent = PerlinaBotEvent,
> {
    readonly #sender: PerlinaBotMessageSender
    readonly event: TEvent
    readonly #command?: PerlinaBotCommandMatch
    #stopped: boolean
    constructor(
        event: TEvent,
        sender: PerlinaBotMessageSender,
        command?: PerlinaBotCommandMatch,
    ) {
        this.event = event
        this.#sender = sender
        this.#stopped = false
        if (command) this.#command = command
    }
    stopPropagation() {
        this.#stopped = true
    }
    get stopped() {
        return this.#stopped
    }
    get target(): PerlinaBotMessageTarget | undefined {
        if (this.event.event_type === 'Message') {
            return {
                platform: this.event.platform,
                self_id: this.event.self_id,
                session:
                    this.event.message_type === 'Group'
                        ? { type: 'Group', group: this.event.group }
                        : { type: 'Private', user: this.event.sender },
                message_id: this.event.message_id,
            }
        }

        if ('session' in this.event) {
            return {
                platform: this.event.platform,
                self_id: this.event.self_id,
                session: this.event.session,
                message_id: this.event.message_id,
            }
        }

        return undefined
    }
    async reply(message: PerlinaBotOutgoingMessage) {
        const target = this.target
        if (!target) {
            throw new PerlinaBotSendError('当前事件没有可回复的会话')
        }

        return this.send(message, target)
    }
    async send(
        message: PerlinaBotOutgoingMessage,
        target: PerlinaBotMessageTarget,
    ) {
        return this.#sender.send(message, target)
    }
    narrow<T extends TEvent>(): PerlinaBotEventContext<T> {
        return this as unknown as PerlinaBotEventContext<T>
    }
    get args(): string[] {
        return [...(this.#command?.args ?? [])]
    }
    withCommand(command: PerlinaBotCommandMatch) {
        const context = new PerlinaBotEventContext(
            this.event,
            this.#sender,
            command,
        )
        if (this.#stopped) context.stopPropagation()

        return context
    }
}
