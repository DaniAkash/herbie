import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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
