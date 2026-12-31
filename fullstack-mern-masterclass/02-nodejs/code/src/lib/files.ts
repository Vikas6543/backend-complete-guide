import { randomUUID } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import path from 'node:path';

/**
 * Write to a temporary file in the same folder, then rename it into place.
 * Readers see the old file or the new one, never half of it.
 */
export async function atomicWriteFile(target: string, data: string | Uint8Array): Promise<void> {
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temp, 'wx'); // fail if it already exists
    try {
      await handle.writeFile(data);
      await handle.sync(); // ask the OS to flush to disk before the rename
    } finally {
      await handle.close();
    }
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** Resolve a user-supplied path, refusing anything outside `root`. */
export function resolveInside(root: string, userPath: string): string {
  if (userPath.includes('\0')) throw new Error('Invalid path');
  const base = path.resolve(root);
  const full = path.resolve(base, userPath);
  const relative = path.relative(base, full);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Path is outside the allowed folder');
  }
  return full;
}
