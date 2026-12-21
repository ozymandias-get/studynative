/**
 * The short-lived cache of the site list.
 *
 * The settings page asks for the whole list every time it is opened, and two
 * consumers ask for it at the same time: the button in the bottom bar and the
 * settings behind it. Building the list is not free — it reads the session of
 * every site the app knows — so the answer is kept for a couple of seconds
 * and the second reader is served from it.
 *
 * The cache never survives a change. A switch that was turned, a session that
 * was cleared and an import that happened all drop it, so the next reader
 * gets the state the app really has.
 *
 * The cache lives in its own module because the two sides of the feature
 * have to agree on it: the service builds the list, and the bridge — which
 * imports the cookies — has to be able to drop it.
 */

import type { SiteSessionListResult } from '../../../shared/types/siteSession.js'
import { createTtlCache } from '../../core/ttlCache.js'

/** How long an answer may be reused. */
const listCache = createTtlCache<SiteSessionListResult>(2000)

export function siteSessionListGeneration(): number {
  return listCache.generation()
}

/**
 * The list of the last read, when it may still be used.
 *
 * A list that is older than the lifetime of the cache is dropped: the state
 * of a site may have changed while it was kept.
 */
export function readCachedSiteSessionList(): SiteSessionListResult | null {
  return listCache.read()
}

/** Remembers the list that was built. */
export function writeCachedSiteSessionList(list: SiteSessionListResult): void {
  listCache.write(list)
}

/** Drops the list: something changed that the list would not show. */
export function invalidateSiteSessionListCache(): void {
  listCache.invalidate()
}
