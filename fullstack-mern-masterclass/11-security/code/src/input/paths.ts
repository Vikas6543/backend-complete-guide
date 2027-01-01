import { realpath } from 'node:fs/promises';
import path from 'node:path';

/** Returns the path only if the file is really inside the folder, also after following links. Otherwise null. */
export async function resolveInside(folder: string, name: string): Promise<string | null> {
  if (name.includes('\0')) return null;
  try {
    const root = await realpath(folder);
    const file = await realpath(path.resolve(root, name));
    const relative = path.relative(root, file);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) ? file : null;
  } catch { return null; } // does not exist
}

/** After login, go back to where the user was: only inside our own site. */
export function safeReturnPath(input: unknown): string {
  if (typeof input !== 'string' || !input.startsWith('/')) return '/';
  const url = URL.parse(input, 'https://own-site.invalid'); // "//evil.example" and "/\evil.example" change the host
  return url?.host === 'own-site.invalid' ? url.pathname + url.search : '/';
}
