import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgent } from '@bun/modules/agents/agents'
import { type Db, openDb } from '@bun/modules/db/db'
import { appliedMigrations } from '@bun/modules/db/migrate'
import { agentTools } from '@bun/modules/db/schema/schema'
import { createApp } from '@bun/server/app'
import { and, eq } from 'drizzle-orm'

let dir: string
let db: Db
let app: ReturnType<typeof createApp>
let agentId: string
let workspaceDir: string

function send(method: string, path: string, json?: unknown) {
  return app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: json === undefined ? undefined : JSON.stringify(json),
  })
}

/** What the agent's own runtime config says, which is what it actually reads. */
function configText(): string {
  const path = join(workspaceDir, '.mcp.json')
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

function switchOn(refId: string) {
  db.insert(agentTools)
    .values({ agentId, kind: 'server', refId, enabled: true })
    .run()
}

function accessRows(refId: string) {
  return db
    .select()
    .from(agentTools)
    .where(and(eq(agentTools.kind, 'server'), eq(agentTools.refId, refId)))
    .all()
}

async function createFiles(overrides: Record<string, unknown> = {}) {
  const response = await send('POST', '/api/tools/servers', {
    name: 'files',
    kind: 'stdio',
    target: 'bunx',
    args: 'mcp-files --root "/notes"',
    ...overrides,
  })
  return response
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'herbie-servers-'))
  const opened = openDb(join(dir, 'herbie.sqlite'))
  db = opened.db
  app = createApp({
    db,
    databasePath: opened.path,
    agentsRoot: join(dir, 'agents'),
    skillsWorkspace: join(dir, 'skills'),
    appliedMigrations: appliedMigrations(opened.sqlite),
    startedAt: Date.now(),
  })

  const agent = createAgent(db, join(dir, 'agents'), {
    name: 'Reader',
    color: 'post',
    brief: 'You read my newsletters each morning.',
    acpAgent: 'claude',
    effort: 'medium',
  })
  agentId = agent.id
  workspaceDir = agent.workspaceDir
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('adding a server', () => {
  test('it comes back in the library', async () => {
    expect((await createFiles()).status).toBe(201)

    const listed = await (await send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(1)
    expect(listed.servers[0]).toMatchObject({
      id: 'files',
      name: 'files',
      kind: 'stdio',
      target: 'bunx',
    })
  })

  test('a second server of the same name gets its own id', async () => {
    await createFiles()
    await createFiles()

    const listed = await (await send('GET', '/api/tools')).json()
    expect(listed.servers.map((s: { id: string }) => s.id)).toEqual([
      'files',
      'files-2',
    ])
  })

  test('it reaches no agent until someone switches it on', async () => {
    await createFiles()
    expect(accessRows('files')).toHaveLength(0)
    expect(configText()).not.toContain('files')
  })

  test('an http server on a non web scheme is refused', async () => {
    const response = await createFiles({
      kind: 'http',
      target: 'file:///etc/passwd',
    })
    expect(response.status).toBe(400)

    const listed = await (await send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(0)
  })
})

describe('changing a server', () => {
  test('every agent holding it gets the new command', async () => {
    await createFiles()
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    expect(configText()).toContain('bunx')

    await send('PATCH', '/api/tools/servers/files', { target: 'uvx' })

    const after = configText()
    expect(after).toContain('uvx')
    expect(after).not.toContain('bunx')
  })

  test('a rename leaves no entry behind under the old name', async () => {
    await createFiles()
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    await send('PATCH', '/api/tools/servers/files', { name: 'notes' })

    const after = configText()
    expect(after).toContain('notes')
    expect(after).not.toContain('"files"')
  })

  test('an agent that has it switched off is left alone', async () => {
    await createFiles()
    switchOn('files')
    db.update(agentTools).set({ enabled: false }).run()

    await send('PATCH', '/api/tools/servers/files', { target: 'uvx' })
    expect(configText()).not.toContain('uvx')
  })

  test('a target that does not fit the stored kind is refused', async () => {
    await createFiles({ kind: 'http', target: 'https://example.com/mcp' })

    const response = await send('PATCH', '/api/tools/servers/files', {
      target: 'javascript:alert(1)',
    })
    expect(response.status).toBe(400)

    const listed = await (await send('GET', '/api/tools')).json()
    expect(listed.servers[0].target).toBe('https://example.com/mcp')
  })

  test('an unknown server is a 404', async () => {
    expect((await send('PATCH', '/api/tools/servers/ghost', {})).status).toBe(
      404,
    )
  })
})

describe('removing a server', () => {
  test('it leaves the configs of the agents that held it', async () => {
    await createFiles()
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    expect(configText()).toContain('bunx')

    await send('DELETE', '/api/tools/servers/files')
    expect(configText()).not.toContain('bunx')
  })

  test('its switches go with it rather than outliving it', async () => {
    await createFiles()
    switchOn('files')
    expect(accessRows('files')).toHaveLength(1)

    await send('DELETE', '/api/tools/servers/files')

    expect(accessRows('files')).toHaveLength(0)
    const listed = await (await send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(0)
  })

  test('an unknown server is a 404', async () => {
    expect((await send('DELETE', '/api/tools/servers/ghost')).status).toBe(404)
  })
})

describe('a server that needs a secret', () => {
  test('its environment survives being written and read back', async () => {
    expect(
      (await createFiles({ env: { NOTES_TOKEN: 'placeholder-token' } })).status,
    ).toBe(201)

    const listed = await (await send('GET', '/api/tools')).json()
    expect(JSON.parse(listed.servers[0].env)).toEqual({
      NOTES_TOKEN: 'placeholder-token',
    })
  })

  test('the agent holding it gets the value in its own config', async () => {
    await createFiles({ env: { NOTES_TOKEN: 'placeholder-token' } })
    switchOn('files')
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    const config = JSON.parse(configText())
    expect(config.mcpServers.files.command).toBe('bunx')
    expect(config.mcpServers.files.env).toEqual({
      NOTES_TOKEN: 'placeholder-token',
    })
  })

  test('changing it rewrites every config that was holding the old one', async () => {
    await createFiles({ env: { NOTES_TOKEN: 'first-placeholder' } })
    switchOn('files')
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    // Positive first, so the absence asserted below cannot pass on a file
    // that never held the old value at all.
    expect(configText()).toContain('first-placeholder')

    const response = await send('PATCH', '/api/tools/servers/files', {
      env: { NOTES_TOKEN: 'second-placeholder' },
    })
    expect(response.status).toBe(200)

    expect(configText()).toContain('second-placeholder')
    expect(configText()).not.toContain('first-placeholder')
  })

  test('a server with no secrets writes no empty field', async () => {
    await createFiles()
    switchOn('files')
    await send('PATCH', `/api/tools/access/${agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    const config = JSON.parse(configText())
    expect(config.mcpServers.files.command).toBe('bunx')
    expect(config.mcpServers.files.env).toBeUndefined()
  })

  test('a command server is refused headers', async () => {
    const response = await createFiles({
      headers: { Authorization: 'Bearer placeholder' },
    })
    expect(response.status).toBe(400)

    const listed = await (await send('GET', '/api/tools')).json()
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
    const response = await send('PATCH', '/api/tools/servers/files', {
      headers: { Authorization: 'Bearer placeholder' },
    })
    expect(response.status).toBe(400)

    const listed = await (await send('GET', '/api/tools')).json()
    expect(JSON.parse(listed.servers[0].headers)).toEqual({})
  })

  test('a url server hands its headers to a runtime that takes one', async () => {
    // Claude Code refuses an http server at project scope, and several
    // runtimes have no project config at all, so this runs on one that has
    // both a project file and http support.
    const remote = createAgent(db, join(dir, 'agents'), {
      name: 'Remote',
      color: 'ops',
      brief: 'You read the shared workspace.',
      acpAgent: 'cursor',
      effort: 'medium',
    })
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
    db.insert(agentTools)
      .values({
        agentId: remote.id,
        kind: 'server',
        refId: 'remote',
        enabled: true,
      })
      .run()

    const response = await send('PATCH', `/api/tools/access/${remote.id}`, {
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
