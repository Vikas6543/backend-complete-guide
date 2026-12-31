// npm run ex src/04-files.ts
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { atomicWriteFile, resolveInside } from './lib/files.ts';

const dir = await mkdtemp(path.join(tmpdir(), 'mern-02-'));
try {
  const file = path.join(dir, 'settings.json');
  await Promise.all([1, 2, 3].map((v) => atomicWriteFile(path.join(dir, `f${v}.json`), JSON.stringify({ v }))));
  await atomicWriteFile(file, '{"theme":"dark"}');
  console.log('content:', await readFile(file, 'utf8'));
  console.log('no temp files left:', (await readdir(dir)).sort());

  // Handle ENOENT when you use the file. Checking first leaves a race.
  try {
    await readFile(path.join(dir, 'missing.json'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    console.log('missing file handled by code: ENOENT');
  }
  for (const input of ['invoices/1.pdf', '..notes/a.txt', '../../etc/passwd']) {
    try {
      console.log(input, '->', path.relative(dir, resolveInside(dir, input)).split(path.sep).join('/'));
    } catch (error) {
      console.log(input, '->', (error as Error).message);
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
