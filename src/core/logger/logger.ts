export type PerlinaBotLogLevel = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_PRIORITY: Record<PerlinaBotLogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
}

function parseLogLevel(value: string | undefined): PerlinaBotLogLevel {
    const normalized = value?.trim().toLowerCase()
    if (
        normalized === 'debug' ||
        normalized === 'info' ||
        normalized === 'warn' ||
        normalized === 'error'
    ) {
        return normalized
    }

    return 'info'
}

export class PerlinaBotLogger {
    readonly level: PerlinaBotLogLevel
    constructor(
        readonly name: string,
        level: PerlinaBotLogLevel = parseLogLevel(process.env.LOG_LEVEL),
    ) {
        this.level = level
    }
    child(subname: string) {
        return new PerlinaBotLogger(`${this.name}:${subname}`, this.level)
    }
    log(...args: unknown[]) {
        this.info(...args)
    }
    debug(...args: unknown[]) {
        this.#write('debug', args)
    }
    info(...args: unknown[]) {
        this.#write('info', args)
    }
    warn(...args: unknown[]) {
        this.#write('warn', args)
    }
    error(...args: unknown[]) {
        this.#write('error', args)
    }
    #write(level: PerlinaBotLogLevel, args: unknown[]) {
        if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.level]) return

        switch (level) {
            case 'debug':
                console.debug(`[debug][${this.name}]`, ...args)
                break
            case 'info':
                console.info(`[info][${this.name}]`, ...args)
                break
            case 'warn':
                console.warn(`[warn][${this.name}]`, ...args)
                break
            case 'error':
                console.error(`[error][${this.name}]`, ...args)
                break
        }
    }
}
