import { describe, expect, test } from 'bun:test'
import {
  parseSecrets,
  readSecrets,
  writeSecrets,
} from '@/components/overlays/mcp-server.secrets'

describe('reading what was typed', () => {
  test('a pair per line becomes a map', () => {
    const { secrets, bad } = parseSecrets(
      'NOTES_TOKEN=placeholder\nREGION=eu',
      'env',
    )
    expect(bad).toBeNull()
    expect(secrets).toEqual({ NOTES_TOKEN: 'placeholder', REGION: 'eu' })
  })

  test('a header keeps a value that contains the separator', () => {
    const { secrets } = parseSecrets(
      'Authorization: Bearer placeholder:with:colons',
      'headers',
    )
    expect(secrets).toEqual({
      Authorization: 'Bearer placeholder:with:colons',
    })
  })

  test('a line that is not a pair is reported rather than dropped', () => {
    const { secrets, bad } = parseSecrets('NOTES_TOKEN=ok\nnonsense', 'env')
    expect(bad).toBe('nonsense')
    expect(secrets).toEqual({})
  })

  test('blank lines are not pairs and not errors', () => {
    const { secrets, bad } = parseSecrets('\n\nREGION=eu\n\n', 'env')
    expect(bad).toBeNull()
    expect(secrets).toEqual({ REGION: 'eu' })
  })
})

describe('showing it back', () => {
  test('what was written survives a round trip', () => {
    const secrets = { Authorization: 'Bearer placeholder' }
    const text = writeSecrets(secrets, 'headers')
    expect(parseSecrets(text, 'headers').secrets).toEqual(secrets)
  })

  test('a stored row that is not a map reads as empty', () => {
    expect(readSecrets('not json')).toEqual({})
    expect(readSecrets('[]')).toEqual({})
    expect(readSecrets('{"A":"b"}')).toEqual({ A: 'b' })
  })
})

describe('whitespace inside a secret', () => {
  test('a value keeps a trailing space, because the secret has one', () => {
    const { secrets, bad } = parseSecrets('TOKEN=abc ', 'env')
    expect(bad).toBeNull()
    expect(secrets.TOKEN).toBe('abc ')
  })

  test('a header value keeps its trailing space too', () => {
    const { secrets } = parseSecrets('Authorization: Bearer abc ', 'headers')
    expect(secrets.Authorization).toBe('Bearer abc ')
  })

  test('a line indented by hand still reads as its name and value', () => {
    const { secrets, bad } = parseSecrets('   TOKEN=abc', 'env')
    expect(bad).toBeNull()
    expect(secrets.TOKEN).toBe('abc')
  })
})
