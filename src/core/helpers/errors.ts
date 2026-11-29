import {
    PerlinaBotBoundaryError,
    type PerlinaBotErrorContext,
} from '@core/types'

export function normalizeError(raw: unknown): Error {
    return raw instanceof Error
        ? raw
        : new Error(typeof raw === 'string' ? raw : String(raw), { cause: raw })
}

export async function guard<T>(
    context: PerlinaBotErrorContext,
    fn: () => T | Promise<T>,
): Promise<T> {
    try {
        return await fn()
    } catch (error) {
        throw new PerlinaBotBoundaryError(`${context.scope} failed`, context, {
            cause: normalizeError(error),
        })
    }
}
