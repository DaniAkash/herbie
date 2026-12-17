import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeBrief } from '@bun/modules/conversation/brief'
import { askShape } from '@bun/modules/conversation/reporting.schemas'

const question = (options: string[]) => ({
  questions: [{ q: 'Which?', type: 'radio' as const, options }],
})

describe('what the agent is allowed to ask', () => {
  test('wants a real choice, and not more than six', () => {
    expect(askShape.safeParse(question(['a'])).success).toBe(false)
    expect(askShape.safeParse(question(['a', 'b'])).success).toBe(true)
    expect(
      askShape.safeParse(question(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).success,
    ).toBe(false)
  })

  test('refuses an argument nobody declared', () => {
    expect(
      askShape.safeParse({ ...question(['a', 'b']), title: 'Pick one' })
        .success,
    ).toBe(false)
  })
})

describe('the brief on disk', () => {
  const input = {
    name: 'Scout',
    brief: 'Watch the repositories.',
    rules: [],
    autonomy: 'ask' as const,
  }

  test('leaves instructions that were already in the workspace alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herbie-brief-'))
    writeFileSync(join(dir, 'AGENTS.md'), '# House\n\nRun the tests.\n', 'utf8')

    writeBrief(dir, input)
    const after = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
    expect(after).toContain('Run the tests.')
    expect(after).toContain('Watch the repositories.')
  })

  test('replaces its own section rather than stacking another one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'herbie-brief-'))
    writeFileSync(join(dir, 'CLAUDE.md'), 'Keep me.\n', 'utf8')

    writeBrief(dir, input)
    writeBrief(dir, { ...input, brief: 'Watch the issues instead.' })

    const after = readFileSync(join(dir, 'CLAUDE.md'), 'utf8')
    expect(after).toContain('Keep me.')
    expect(after).toContain('Watch the issues instead.')
    expect(after).not.toContain('Watch the repositories.')
    expect(after.split('herbie:begin').length - 1).toBe(1)
  })
})
