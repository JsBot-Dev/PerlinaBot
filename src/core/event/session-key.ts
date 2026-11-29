import type { PerlinaBotEvent, PerlinaBotSession } from '@core/types'

function sessionPart(session: PerlinaBotSession): string {
    return session.type === 'Group'
        ? `g:${session.group.group_id}`
        : `p:${session.user.user_id}`
}

/**
 * 计算事件所属的会话键。同一个键的事件严格串行，不同键可以并发。
 * 键包含平台与 self_id，避免多账号之间互相阻塞。
 */
export function eventSessionKey(event: PerlinaBotEvent): string {
    const base = `${event.platform.type}:${event.platform.name}:${event.self_id}`

    if (event.event_type === 'Message') {
        return `${base}:${sessionPart(
            event.message_type === 'Group'
                ? { type: 'Group', group: event.group }
                : { type: 'Private', user: event.sender },
        )}`
    }

    if (event.event_type === 'Notice') {
        if ('session' in event) {
            return `${base}:${sessionPart(event.session)}`
        }

        if ('group' in event) {
            return `${base}:g:${event.group.group_id}`
        }

        return `${base}:notice`
    }

    if (event.event_type === 'Request') {
        if ('group' in event) {
            return `${base}:g:${event.group.group_id}`
        }

        if ('user' in event) {
            return `${base}:p:${event.user.user_id}`
        }

        return `${base}:request`
    }

    return `${base}:meta`
}
