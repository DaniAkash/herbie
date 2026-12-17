import { agentTools, mcpServers, skills } from '@bun/modules/db/schema/schema'
import { applyAccess } from '@bun/modules/tools/access'
import {
  createServer,
  deleteServer,
  nameTaken,
  readServer,
  updateServer,
} from '@bun/modules/tools/servers'
import type { Deps } from '@bun/server/deps'
import {
  accessBody,
  authFitsKind,
  createServerBody,
  targetFitsKind,
  updateServerBody,
} from '@bun/shared/schemas'
import { zValidator } from '@hono/zod-validator'
import { and, asc, eq } from 'drizzle-orm'
import { Hono } from 'hono'

/**
 * The shared library, plus which agent may reach what.
 *
 * Servers and skills are defined once. `access` carries the per agent
 * switches, so two agents reading the same library can see different sets.
 */
/** Names are what a config entry is keyed by, so two servers cannot share one. */
const NAME_TAKEN = 'Another server already uses that name'

export function toolsRoute(deps: Deps) {
  return new Hono()
    .get('/', (c) => {
      const servers = deps.db
        .select()
        .from(mcpServers)
        .orderBy(asc(mcpServers.name))
        .all()
      const skillRows = deps.db
        .select()
        .from(skills)
        .orderBy(asc(skills.name))
        .all()
      return c.json({ servers, skills: skillRows })
    })
    .post('/servers', zValidator('json', createServerBody), (c) => {
      const body = c.req.valid('json')
      if (nameTaken(deps.db, body.name)) {
        return c.json({ error: NAME_TAKEN }, 409)
      }
      const draft = {
        ...body,
        env: JSON.stringify(body.env),
        headers: JSON.stringify(body.headers),
      }
      return c.json({ server: createServer(deps.db, draft) }, 201)
    })
    .patch('/servers/:id', zValidator('json', updateServerBody), async (c) => {
      const before = readServer(deps.db, c.req.param('id'))
      if (!before) return c.json({ error: 'no such server' }, 404)

      const { env, headers, ...rest } = c.req.valid('json')
      const patch = {
        ...rest,
        ...(env === undefined ? {} : { env: JSON.stringify(env) }),
        ...(headers === undefined ? {} : { headers: JSON.stringify(headers) }),
      }
      // Checked against the merged row rather than the body: a change to the
      // target alone arrives without the kind, and a change to the kind alone
      // arrives without the target.
      const merged = { ...before, ...patch }
      if (nameTaken(deps.db, merged.name, before.id)) {
        return c.json({ error: NAME_TAKEN }, 409)
      }
      if (!targetFitsKind(merged.kind, merged.target)) {
        return c.json(
          { error: 'An http server needs an http or https url' },
          400,
        )
      }
      if (
        !authFitsKind(merged.kind, {
          env: JSON.parse(merged.env),
          headers: JSON.parse(merged.headers),
        })
      ) {
        return c.json(
          {
            error:
              'A command server takes environment variables, a url server takes headers',
          },
          400,
        )
      }

      const { server, notes } = await updateServer(deps.db, before, patch)
      return c.json({ server, notes })
    })
    .delete('/servers/:id', async (c) => {
      const server = readServer(deps.db, c.req.param('id'))
      if (!server) return c.json({ error: 'no such server' }, 404)
      const notes = await deleteServer(deps.db, server)
      return c.json({ deleted: true, notes })
    })
    .get('/access/:agentId', (c) => {
      const rows = deps.db
        .select()
        .from(agentTools)
        .where(eq(agentTools.agentId, c.req.param('agentId')))
        .all()
      return c.json({ access: rows })
    })
    .patch('/access/:agentId', zValidator('json', accessBody), async (c) => {
      const agentId = c.req.param('agentId')
      const { kind, refId, enabled } = c.req.valid('json')
      const updatedAt = new Date().toISOString()

      // Upserting on the unique index rather than reading first and then
      // writing: two switches flipped quickly would otherwise both read the
      // same absent row and both insert.
      deps.db
        .insert(agentTools)
        .values({ agentId, kind, refId, enabled, updatedAt })
        .onConflictDoUpdate({
          target: [agentTools.agentId, agentTools.kind, agentTools.refId],
          set: { enabled, updatedAt },
        })
        .run()

      const row = deps.db
        .select()
        .from(agentTools)
        .where(
          and(
            eq(agentTools.agentId, agentId),
            eq(agentTools.kind, kind),
            eq(agentTools.refId, refId),
          ),
        )
        .get()

      // The row is the record of what was asked for and is written either
      // way. Writing the runtime's own config is the part that can fail, on
      // a runtime whose format this build does not know, so it is reported
      // rather than allowed to undo the setting.
      const note = await applyAccess(deps.db, {
        agentId,
        kind,
        refId,
        enabled,
        skillsWorkspace: deps.skillsWorkspace,
      })

      return c.json({ access: row, note })
    })
}
