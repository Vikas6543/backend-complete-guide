// npm run ex src/12-permissions.ts
// The permission model limits what a process may do, even if a dependency is malicious.
import { spawnSync } from 'node:child_process';

const code = `
  try { require('node:fs').readFileSync(process.argv[1]); console.log('file read'); }
  catch (e) { console.log(e.code, e.permission); }
  try { require('node:child_process').execSync('echo hi'); console.log('command ran'); }
  catch (e) { console.log(e.code, e.permission); }`;
for (const flags of [[], ['--permission']]) {
  const { stdout, stderr } = spawnSync(process.execPath, [...flags, '-e', code, import.meta.filename], { encoding: 'utf8' });
  console.log(flags[0] ?? 'no flags', '->', stdout.trim().split('\n').join(' | ') || stderr);
}
