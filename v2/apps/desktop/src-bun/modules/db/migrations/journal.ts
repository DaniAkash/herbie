import init from './0000_init_schema.sql' with { type: 'text' }
import agentUi from './0001_add_agent_ui_tables.sql' with { type: 'text' }
import agentConfig from './0002_add_agent_config.sql' with { type: 'text' }
import transcriptCursors from './0003_add_transcript_cursors.sql' with {
  type: 'text',
}
import retireMessages from './0004_retire_messages_for_transcript.sql' with {
  type: 'text',
}
import sessionGeneration from './0005_add_session_generation_to_agents.sql' with {
  type: 'text',
}
import routineRuns from './0006_add_routine_runs.sql' with { type: 'text' }

import agentShape from './0007_add_agent_shape.sql' with { type: 'text' }

import notifications from './0008_add_notifications.sql' with { type: 'text' }

import serverAuth from './0009_add_mcp_server_auth.sql' with { type: 'text' }

export interface Migration {
  readonly name: string
  readonly sql: string
  /**
   * Names an earlier build recorded this same migration under.
   *
   * The ledger is keyed by string, so a renamed migration would otherwise read
   * as pending and run its DDL a second time against a database that already
   * has it.
   */
  readonly aliases?: readonly string[]
}

/**
 * Migrations in application order, embedded rather than read from disk.
 *
 * drizzle-kit still generates the `.sql` files and they stay the source of
 * truth, but the sidecar ships as a single compiled binary with no directory
 * to resolve against, so the contents travel inside it as text imports. A new
 * migration is appended here in the same commit that generates it.
 */
export const MIGRATIONS: readonly Migration[] = [
  { name: '0000_init_schema', sql: init },
  { name: '0001_add_agent_ui_tables', sql: agentUi },
  { name: '0002_add_agent_config', sql: agentConfig },
  { name: '0003_add_transcript_cursors', sql: transcriptCursors },
  { name: '0004_retire_messages_for_transcript', sql: retireMessages },
  { name: '0005_add_session_generation_to_agents', sql: sessionGeneration },
  { name: '0006_add_routine_runs', sql: routineRuns },
  {
    name: '0007_add_agent_shape',
    sql: agentShape,
    aliases: ['0006_add_agent_shape'],
  },
  { name: '0008_add_notifications', sql: notifications },
  { name: '0009_add_mcp_server_auth', sql: serverAuth },
]
