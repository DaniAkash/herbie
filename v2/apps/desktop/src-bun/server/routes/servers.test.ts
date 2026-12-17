import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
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

describe('adding a server', () => {
  test('it comes back in the library', async () => {
    expect((await createFiles()).status).toBe(201)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(1)
    expect(listed.servers[0]).toMatchObject({
      id: 'files',
      name: 'files',
      kind: 'stdio',
      target: 'bunx',
    })
  })

  test('two names that read the same still get their own ids', async () => {
    await createFiles()
    // Names are unique, but the id is a slug of the name, so two different
    // names can still want the same one.
    expect((await createFiles({ name: 'files!' })).status).toBe(201)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers.map((s: { id: string }) => s.id).sort()).toEqual([
      'files',
      'files-2',
    ])
  })

  test('it reaches no agent until someone switches it on', async () => {
    await createFiles()
    expect(h.accessRows('files')).toHaveLength(0)
    expect(h.configText()).not.toContain('files')
  })

  test('an http server on a non web scheme is refused', async () => {
    const response = await createFiles({
      kind: 'http',
      target: 'file:///etc/passwd',
    })
    expect(response.status).toBe(400)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(0)
  })
})

describe('changing a server', () => {
  test('every agent holding it gets the new command', async () => {
    await createFiles()
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    expect(h.configText()).toContain('bunx')

    await h.send('PATCH', '/api/tools/servers/files', { target: 'uvx' })

    const after = h.configText()
    expect(after).toContain('uvx')
    expect(after).not.toContain('bunx')
  })

  test('a rename leaves no entry behind under the old name', async () => {
    await createFiles()
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })

    await h.send('PATCH', '/api/tools/servers/files', { name: 'notes' })

    const after = h.configText()
    expect(after).toContain('notes')
    expect(after).not.toContain('"files"')
  })

  test('an agent that has it switched off is left alone', async () => {
    await createFiles()
    h.switchOn('files')
    h.db.update(agentTools).set({ enabled: false }).run()

    await h.send('PATCH', '/api/tools/servers/files', { target: 'uvx' })
    expect(h.configText()).not.toContain('uvx')
  })

  test('a target that does not fit the stored kind is refused', async () => {
    await createFiles({ kind: 'http', target: 'https://example.com/mcp' })

    const response = await h.send('PATCH', '/api/tools/servers/files', {
      target: 'javascript:alert(1)',
    })
    expect(response.status).toBe(400)

    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers[0].target).toBe('https://example.com/mcp')
  })

  test('an unknown server is a 404', async () => {
    expect((await h.send('PATCH', '/api/tools/servers/ghost', {})).status).toBe(
      404,
    )
  })
})

describe('removing a server', () => {
  test('it leaves the configs of the agents that held it', async () => {
    await createFiles()
    await h.send('PATCH', `/api/tools/access/${h.agentId}`, {
      kind: 'server',
      refId: 'files',
      enabled: true,
    })
    expect(h.configText()).toContain('bunx')

    await h.send('DELETE', '/api/tools/servers/files')
    expect(h.configText()).not.toContain('bunx')
  })

  test('its switches go with it rather than outliving it', async () => {
    await createFiles()
    h.switchOn('files')
    expect(h.accessRows('files')).toHaveLength(1)

    await h.send('DELETE', '/api/tools/servers/files')

    expect(h.accessRows('files')).toHaveLength(0)
    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(0)
  })

  test('an unknown server is a 404', async () => {
    expect((await h.send('DELETE', '/api/tools/servers/ghost')).status).toBe(
      404,
    )
  })
})

describe('what a name has to be', () => {
  test('a second server cannot take a name that is already in use', async () => {
    await createFiles()

    const again = await createFiles()

    expect(again.status).toBe(409)
    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers).toHaveLength(1)
  })

  test('the same name in another case is the same name', async () => {
    await createFiles()
    expect((await createFiles({ name: 'FILES' })).status).toBe(409)
  })

  test('renaming onto another server is refused', async () => {
    await createFiles()
    await createFiles({ name: 'notes' })

    const renamed = await h.send('PATCH', '/api/tools/servers/notes', {
      name: 'files',
    })

    expect(renamed.status).toBe(409)
    const listed = await (await h.send('GET', '/api/tools')).json()
    expect(listed.servers.map((s: { name: string }) => s.name).sort()).toEqual([
      'files',
      'notes',
    ])
  })

  test('a server keeping its own name is not refused', async () => {
    await createFiles()
    const same = await h.send('PATCH', '/api/tools/servers/files', {
      name: 'files',
      target: 'bunx',
    })
    expect(same.status).toBe(200)
  })
})
