/**
 * Where the data of a session partition lives on disk.
 *
 * Chromium keeps the data of a `persist:` partition under
 * `<userData>/Partitions/<name>`: the `persist:` prefix is dropped and the
 * characters a path may not hold are replaced.
 *
 * The folder is computed once, here, because three places address it: the
 * cache rules of the system handlers, the rules of the cache registry and the
 * session feature, which asks whether a partition was ever used.
 */

import path from 'node:path'

import { normalizePartitionKey } from './livePartitionRegistry.js'

/**
 * Windows rejects these device names even with an extension (`con.txt`).
 * Shared by partition folder naming and profile-name validation.
 */
export const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

export function getPartitionDirectoryName(partition: string): string {
  let name = normalizePartitionKey(String(partition ?? ''))
    // Drop control characters and replace characters Windows forbids.
    .replaceAll(/[\u0000-\u001f\u007f]/g, '_')
    .replaceAll(/["*/:<>?\\|]/g, '_')
    // Windows strips trailing dots/spaces and rejects reserved device names.
    .replaceAll(/[. ]+$/g, '')
  if (!name || name === '.' || name === '..') name = '_'
  if (WINDOWS_RESERVED_NAME.test(name)) name = `${name}_`
  return name
}

/**
 * The folder a partition keeps its data in, under the given user data folder.
 */
export function getPartitionDirectory(userDataPath: string, partition: string): string {
  return path.join(userDataPath, 'Partitions', getPartitionDirectoryName(partition))
}
