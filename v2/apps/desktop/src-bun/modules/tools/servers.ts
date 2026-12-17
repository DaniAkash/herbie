import { uniqueSlug } from '@bun/lib/slug'
import type { Db } from '@bun/modules/db/db'
import { agents, agentTools, mcpServers } from '@bun/modules/db/schema/schema'
import { type McpServerRow, setServerAccess } from '@bun/modules/tools/linking'
import { and, eq } from 'drizzle-orm'

/**
 * The shared library's write side.
 *
 * A server is a row plus, for every agent that has it switched on, an entry
 * in that agent's own runtime config. The row is one write; the configs are
 * as many as there are agents holding it, and they are what makes a change
 * here reach the agent rather than stopping at the table.
 */

export interface ServerDraft {
  readonly name: string
  readonly kind: string
  readonly target: string
  readonly args: string
  /** Stored as json text, which is the shape the column takes. */
  readonly env: string
  readonly headers: string
}

/** One agent's note about a config this build could not write. */
export interface LinkNote {
  readonly agentId: string
  readonly reason: string
}

/**
 * A readable id, from the name, unique within the table.
 *
 * A slug rather than a uuid for the same reason an agent gets one: it is what
 * `agent_tools.ref_id` carries, and a person reading those rows should be
 * able to tell which server they are looking at.
 */
function slugFor(db: Db, name: string): string {
  const taken = new Set(
    db
      .select({ id: mcpServers.id })
      .from(mcpServers)
      .all()
      .map((row) => row.id),
  )
  return uniqueSlug(name, taken, 'server')
}

export function readServer(db: Db, id: string): McpServerRow | undefined {
  return db.select().from(mcpServers).where(eq(mcpServers.id, id)).get()
}

/** The agents holding this server switched on, which are the ones to rewrite. */
function holders(db: Db, serverId: string) {
  return db
    .select({
      id: agents.id,
      runtimeId: agents.acpAgent,
      dir: agents.workspaceDir,
    })
    .from(agentTools)
    .innerJoin(agents, eq(agents.id, agentTools.agentId))
    .where(
      and(
        eq(agentTools.kind, 'server'),
        eq(agentTools.refId, serverId),
        eq(agentTools.enabled, true),
      ),
    )
    .all()
}

async function writeFor(
  holder: { id: string; runtimeId: string; dir: string },
  server: McpServerRow,
  enabled: boolean,
): Promise<LinkNote | null> {
  const result = await setServerAccess({
    runtimeId: holder.runtimeId,
    workspaceDir: holder.dir,
    server,
    enabled,
  })
  if (result.linked) return null
  return { agentId: holder.id, reason: result.reason ?? 'could not write' }
}

/**
 * Whether another server already answers to this name.
 *
 * A config entry is keyed by the server's name rather than by its id, so two
 * rows sharing a name write to the same entry: switching one on overwrites
 * the other's command, and switching one off deletes the other's entry.
 */
export function nameTaken(db: Db, name: string, exceptId?: string): boolean {
  const fold = (value: string) => value.trim().toLowerCase()
  return db
    .select()
    .from(mcpServers)
    .all()
    .some((row) => fold(row.name) === fold(name) && row.id !== exceptId)
}

export function createServer(db: Db, draft: ServerDraft): McpServerRow {
  const id = slugFor(db, draft.name)
  db.insert(mcpServers)
    .values({
      id,
      name: draft.name,
      kind: draft.kind,
      target: draft.target,
      args: draft.args,
      env: draft.env,
      headers: draft.headers,
    })
    .run()
  // Nothing is linked here on purpose: access defaults to off, so a new
  // server reaches no agent until someone switches it on.
  return db
    .select()
    .from(mcpServers)
    .where(eq(mcpServers.id, id))
    .get() as McpServerRow
}

/**
 * Changes the row, then rewrites every config that was holding the old one.
 *
 * The unlink runs against the row as it was, because a config entry is keyed
 * by the server's name: renaming and then unlinking would look for a name
 * that was never written and leave the old entry behind, still pointing at
 * the old command.
 */
export async function updateServer(
  db: Db,
  before: McpServerRow,
  patch: Partial<ServerDraft>,
): Promise<{ server: McpServerRow; notes: readonly LinkNote[] }> {
  const after: McpServerRow = { ...before, ...patch }
  db.update(mcpServers)
    .set({
      name: after.name,
      kind: after.kind,
      target: after.target,
      args: after.args,
      env: after.env,
      headers: after.headers,
    })
    .where(eq(mcpServers.id, before.id))
    .run()

  const notes: LinkNote[] = []
  for (const holder of holders(db, before.id)) {
    // A failed unlink is reported rather than dropped: the link that follows
    // writes the new name and would leave the old entry behind, still
    // holding the old command, with nothing on screen to say so.
    const removed = await writeFor(holder, before, false)
    if (removed) notes.push(removed)
    const note = await writeFor(holder, after, true)
    if (note) notes.push(note)
  }

  return { server: after, notes }
}

/**
 * Takes the server out of every config holding it, then out of the tables.
 *
 * The switch rows go too. `agent_tools.ref_id` is plain text with no foreign
 * key, so rows left behind would survive the server and keep reading as a
 * switch that is on, for a server nothing can resolve.
 */
export async function deleteServer(
  db: Db,
  server: McpServerRow,
): Promise<readonly LinkNote[]> {
  const notes: LinkNote[] = []
  for (const holder of holders(db, server.id)) {
    const note = await writeFor(holder, server, false)
    if (note) notes.push(note)
  }

  db.delete(agentTools)
    .where(and(eq(agentTools.kind, 'server'), eq(agentTools.refId, server.id)))
    .run()
  db.delete(mcpServers).where(eq(mcpServers.id, server.id)).run()

  return notes
}
