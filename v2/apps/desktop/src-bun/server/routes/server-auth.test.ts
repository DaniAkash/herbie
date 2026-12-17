import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { agentTools } from '@bun/modules/db/schema/schema'
import {
  filesBody,
  type Harness,
  startHarness,
} from '@bun/server/routes/servers.harness'

let h: Harness

beforeEach(() => {
  h = startHarness()
})

afterEach(() => {
  h.close()
})

function createFiles(overrides: Record<string, unknown> = {}) {
  return h.send('POST', '/api/tools/servers', filesBody(overrides))
}

describe('a server that needs a secret', () => {
  test('its environment survives being written and read back', async () => {
    expect(
      (await createFiles({ env: { NOTES_TOKEN: 'placeholder-token' } })).status,
    ).toBe(201)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(JSON.parse(listed.servers[0].env)).toEqual({
      NOTES_TOKEN: 'placeholder-token',
    })
  })

  test('the agent holding it gets the value in its own config', async () => {
    await createFiles({ env: { NOTES_TOKEN: 'placeholder-token' } })
    h.switchOn('files')
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    const config = JSON.parse(h.configText())
    expect(config.mcpServers.files.command).toBe('bunx')
    expect(config.mcpServers.files.env).toEqual({
      NOTES_TOKEN: 'placeholder-token',
    })
  })

  test('changing it rewrites every config that was holding the old one', async () => {
    await createFiles({ env: { NOTES_TOKEN: 'first-placeholder' } })
    h.switchOn('files')
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    // Positive first, so the absence asserted below cannot pass on a file
    // that never held the old value at all.
    expect(h.configText()).toContain('first-placeholder')

    const response = await h.send('PATCH', '/api/tools/servers/files', {
      env: { NOTES_TOKEN: 'second-placeholder' },
    })
    expect(response.status).toBe(200)

    expect(h.configText()).toContain('second-placeholder')
    expect(h.configText()).not.toContain('first-placeholder')
  })

  test('a server with no secrets writes no empty field', async () => {
    await createFiles()
    h.switchOn('files')
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    const config = JSON.parse(h.configText())
    expect(config.mcpServers.files.command).toBe('bunx')
    expect(config.mcpServers.files.env).toBeUndefined()
  })

  test('a command server is refused headers', async () => {
    const response = await createFiles({
      headers: { Authorization: 'Bearer placeholder' },
    })
    expect(response.status).toBe(400)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(0)
  })

  test('a url server is refused environment variables', async () => {
    const response = await createFiles({
      kind: 'http',
      target: 'https://example.com/mcp',
      env: { NOTES_TOKEN: 'placeholder-token' },
    })
    expect(response.status).toBe(400)
  })

  test('a change that would mismatch the stored kind is refused', async () => {
    await createFiles()
    const response = await h.send('PATCH', '/api/tools/servers/files', {
      headers: { Authorization: 'Bearer placeholder' },
    })
    expect(response.status).toBe(400)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(JSON.parse(listed.servers[0].headers)).toEqual({})
  })

  test('a url server hands its headers to a runtime that takes one', async () => {
    // Claude Code refuses an http server at project scope, and several
    // runtimes have no project config at all, so this runs on one that has
    // both a project file and http support.
    const remote = h.addAgent('Remote', 'cursor')
    // The writer refuses a runtime that has never run, because it will not
    // invent a config directory it has not seen.
    mkdirSync(join(remote.workspaceDir, '.cursor'), { recursive: true })

    await createFiles({
      name: 'remote',
      kind: 'http',
      target: 'https://example.com/mcp',
      args: '',
      headers: { Authorization: 'Bearer placeholder-token' },
    })
    h.db
      .insert(agentTools)
      .values({
        agentId: remote.id,
        kind: 'server',
        refId: 'remote',
        enabled: true,
      })
      .run()

    const response = await h.send('PATCH', `/api/tools/access/${remote.id}`, {
      kind: 'server',
      refId: 'remote',
      enabled: true,
    })
    expect(response.status).toBe(200)

    const written = readdirSync(remote.workspaceDir, { recursive: true })
      .map((entry) => join(remote.workspaceDir, String(entry)))
      .filter((path) => statSync(path).isFile())
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n')

    expect(written).toContain('https://example.com/mcp')
    expect(written).toContain('Bearer placeholder-token')
  })

  test('a nameless key is refused', async () => {
    const response = await createFiles({ env: { '   ': 'placeholder' } })
    expect(response.status).toBe(400)
  })
})
