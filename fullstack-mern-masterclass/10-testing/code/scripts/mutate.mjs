// npm run test:mutants
// Changes the code in small ways, one at a time, and runs the unit tests. If
// they stay green, nobody checks that part. Stryker does this properly.
// Works on a copy in .mutants/, never on your files.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FILE = 'src/pricing/price.ts';
const TEST = process.env.TEST_COMMAND ?? 'npx vitest run --project unit --root .mutants';
const CHANGES = [[/ >= /g, ' > '], [/ < /g, ' <= '], [/ > /g, ' >= '], [/ \+ /g, ' - '], [/ - /g, ' + '], [/ \* /g, ' / '], [/Math\.floor/g, 'Math.round'], [/Math\.min/g, 'Math.max'], [/ \? 0 : /g, ' ? 1 : ']];

const copy = path.resolve('.mutants');
rmSync(copy, { recursive: true, force: true });
mkdirSync(copy);
for (const name of ['src', 'test', 'package.json', 'tsconfig.json', 'vitest.config.ts']) cpSync(name, path.join(copy, name), { recursive: true });
const original = readFileSync(FILE, 'utf8');
const passes = () => spawnSync(TEST, { shell: true, stdio: 'ignore' }).status === 0;

if (!passes()) { console.error('The tests already fail without a change.'); process.exit(1); }
let killed = 0, survived = 0;
for (const [pattern, replacement] of CHANGES) {
  for (const match of original.matchAll(pattern)) {
    const start = original.lastIndexOf('\n', match.index) + 1;
    const lineText = original.slice(start, original.indexOf('\n', match.index));
    if (/^\s*(\/\/|\*|\/\*)/.test(lineText)) continue;
    writeFileSync(path.join(copy, FILE), original.slice(0, match.index) + replacement + original.slice(match.index + match[0].length));
    if (!passes()) { killed++; continue; }
    survived++;
    const near = original.slice(Math.max(start, match.index - 12), match.index + match[0].length + 12).trim();
    console.log(`SURVIVED line ${original.slice(0, match.index).split('\n').length}: "${match[0].trim()}" -> "${replacement.trim()}" in ... ${near} ...`);
  }
}
console.log(`${killed} found by the tests, ${survived} not found`);
rmSync(copy, { recursive: true, force: true });
