import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const LAYERS = ['domain', 'application', 'infrastructure'];
export interface SourceFile { file: string; text: string }

export const readSources = (root: string): SourceFile[] => readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts')).map((f) => ({ file: f.split(path.sep).join('/'), text: readFileSync(path.join(root, f), 'utf8') }));

/**
 * Two rules:
 * 1. A module may use another module only through its index.ts.
 * 2. Inside a module, dependencies point inwards: domain knows nobody,
 *    application knows domain, infrastructure knows both.
 */
export function findViolations(files: readonly SourceFile[]): string[] {
  const problems: string[] = [];
  for (const { file, text } of files) {
    for (const [, target] of text.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) {
      const to = path.posix.join(path.posix.dirname(file), target as string);
      const [fromModule, fromLayer] = file.split('/') as [string, string?];
      const [toModule, toLayer] = to.split('/') as [string, string?];
      if (!file.includes('/')) continue; // compose.ts and demo.ts sit above the modules
      if (toModule !== fromModule) {
        if (toModule !== 'shared' && to !== `${toModule}/index.ts`) problems.push(`${file} reaches into ${to}`);
        if (fromModule === 'shared') problems.push(`${file} must not depend on ${to}`);
      } else {
        const [from, target_] = [LAYERS.indexOf(fromLayer ?? ''), LAYERS.indexOf(toLayer ?? '')];
        if (from !== -1 && (target_ === -1 || target_ > from)) problems.push(`${file} points outwards to ${to}`);
      }
    }
  }
  return problems;
}
