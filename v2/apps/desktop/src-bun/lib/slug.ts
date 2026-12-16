/**
 * A readable id, from a name, unique within whatever already exists.
 *
 * Shared by the two tables whose ids are read by people rather than only by
 * code: an agent's id is also its folder name, and a server's id is what
 * `agent_tools.ref_id` carries, so both want to be recognisable at a glance.
 */
export function uniqueSlug(
  name: string,
  taken: ReadonlySet<string>,
  fallback: string,
): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || fallback

  if (!taken.has(base)) return base
  for (let n = 2; ; n += 1) {
    const next = `${base}-${n}`
    if (!taken.has(next)) return next
  }
}
