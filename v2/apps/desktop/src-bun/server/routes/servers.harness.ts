import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgent } from '@bun/modules/agents/agents'
import { type Db, openDb } from '@bun/modules/db/db'
import { appliedMigrations } from '@bun/modules/db/migrate'
import { agentTools } from '@bun/modules/db/schema/schema'
import { createApp } from '@bun/server/app'
import { and, eq } from 'drizzle-orm'

/**
 * One app, one agent, one throwaway directory.
 *
 * Shared because the server tests and the authentication tests need the same
 * world and splitting them left two copies of it, which drift.
 */
export interface Harness {
  readonly db: Db
  readonly dir: string
  readonly agentId: string
  readonly workspaceDir: string
  send(method: string, path: string, json?: unknown): Promise<Response>
  /** What the agent's own runtime config says, which is what it reads. */
  configText(): string
  switchOn(refId: string): void
  accessRows(refId: string): unknown[]
  addAgent(
    name: string,
    runtimeId: string,
  ): { id: string; workspaceDir: string }
  close(): void
}

export function startHarness(): Harness {
  const dir = mkdtempSync(join(tmpdir(), 'herbie-servers-'))
  const opened = openDb(join(dir, 'herbie.sqlite'))
  const db = opened.db
  const agentsRoot = join(dir, 'agents')
  const app = createApp({
    db,
    databasePath: opened.path,
    agentsRoot,
    skillsWorkspace: join(dir, 'skills'),
    appliedMigrations: appliedMigrations(opened.sqlite),
    startedAt: Date.now(),
  })

  const addAgent = (name: string, runtimeId: string) => {
    const agent = createAgent(db, agentsRoot, {
      name,
      color: 'post',
      brief: 'You read my newsletters each morning.',
      acpAgent: runtimeId,
      effort: 'medium',
    })
    return { id: agent.id, workspaceDir: agent.workspaceDir }
  }

  const reader = addAgent('Reader', 'claude')

  return {
    db,
    dir,
    agentId: reader.id,
    workspaceDir: reader.workspaceDir,
    addAgent,
    // Awaited here because hono hands back a response or a promise of one,
    // and a caller that has to know which is a caller with a bug waiting.
    send: async (method, path, json) =>
      await app.request(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: json === undefined ? undefined : JSON.stringify(json),
      }),
    configText: () => {
      try {
        return readFileSync(join(reader.workspaceDir, '.mcp.json'), 'utf8')
      } catch {
        return ''
      }
    },
    switchOn: (refId) => {
      db.insert(agentTools)
        .values({ agentId: reader.id, kind: 'server', refId, enabled: true })
        .run()
    },
    accessRows: (refId) =>
      db
        .select()
        .from(agentTools)
        .where(and(eq(agentTools.kind, 'server'), eq(agentTools.refId, refId)))
        .all(),
    close: () => {
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** The body every test starts from, with whatever it needs changed. */
export function filesBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'files',
    kind: 'stdio',
    target: 'bunx',
    args: 'mcp-files --root "/notes"',
    ...overrides,
  }
}
