/**
 * The two shapes a secret map is written in, and read back as.
 *
 * One pair per line, because that is how both are written everywhere else:
 * an environment file uses `=`, a header uses `:`. Splitting on the first
 * separator only, so a value containing one survives.
 */

export type Secrets = Record<string, string>

export interface Parsed {
  readonly secrets: Secrets
  /** The first line that is not a pair, as written, or null. */
  readonly bad: string | null
}

const SEPARATOR = { env: '=', headers: ':' } as const

export type SecretKind = keyof typeof SEPARATOR

export function parseSecrets(text: string, kind: SecretKind): Parsed {
  const separator = SEPARATOR[kind]
  const secrets: Secrets = {}

  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue

    // Sliced from the line rather than from the trimmed copy, because a
    // secret that ends in a space is still that secret. The trimmed copy
    // decides only whether the line is blank and what to report back.
    const at = line.indexOf(separator)
    const name = at === -1 ? '' : line.slice(0, at).trim()
    const value = at === -1 ? '' : line.slice(at + 1).replace(/^ /, '')

    if (name.length === 0) return { secrets: {}, bad: trimmed }
    secrets[name] = value
  }

  return { secrets, bad: null }
}

export function writeSecrets(secrets: Secrets, kind: SecretKind): string {
  const joiner = kind === 'env' ? '=' : ': '
  return Object.entries(secrets)
    .map(([name, value]) => `${name}${joiner}${value}`)
    .join('\n')
}

/** Stored as json text, and a row written by something else is not a map. */
export function readSecrets(raw: string): Secrets {
  try {
    const parsed: unknown = JSON.parse(raw)
    // An array is an object and is not a map, so it is checked for by name
    // rather than left to pass through as one.
    if (typeof parsed !== 'object' || parsed === null) return {}
    if (Array.isArray(parsed)) return {}
    return parsed as Secrets
  } catch {
    return {}
  }
}
