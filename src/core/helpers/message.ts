import {
    PerlinaBotMessageChain,
    type PerlinaBotMessage,
    type PerlinaBotMessageSegment,
    type PerlinaBotOutgoingMessage,
} from '@core/types'

export function normalizeToString(message: PerlinaBotMessage) {
    if (typeof message === 'string') return message

    let result = ''
    for (const segment of message) {
        switch (segment.type) {
            case 'text':
                result += segment.text
                break
            case 'at':
                result += `[${segment.type}:${segment.user_id}]`
                break
            case 'reply':
                result += `[${segment.type}:${segment.message_id}]`
                break
            case 'image':
            case 'record':
            case 'file':
                result += `[${segment.type}:${segment.file}]`
                break
            case 'unknown':
                result += `[${segment.type}:${segment.raw}]`
                break
            default:
                const _exhaustive: never = segment
                break
        }
    }

    return result
}

export function normalizeToSegments(
    message: PerlinaBotMessage,
): PerlinaBotMessageSegment[] {
    return typeof message === 'string'
        ? [{ type: 'text', text: message }]
        : message
}

export function normalizeOutgoingMessage(
    message: PerlinaBotOutgoingMessage,
): PerlinaBotMessageSegment[] {
    if (typeof message === 'string') return [{ type: 'text', text: message }]

    if (message instanceof PerlinaBotMessageChain) return [...message.build()]

    return message
}
