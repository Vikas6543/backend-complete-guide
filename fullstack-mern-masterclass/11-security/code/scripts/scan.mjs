// npm run scan      (or: node scripts/scan.mjs <folder>)
// A very small security scanner: it searches for risky text patterns. Real tools
// such as Semgrep or CodeQL understand the code. This shows the idea.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const RULES = [
  ['secret in the code', /AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|rzp_live_\w{8,}|(password|secret|api_?key)\s*[:=]\s*['"][^'"\s]{8,}['"]/i],
  ['request data goes directly into a query', /(find\w*|update\w*|delete\w*)\([^;]*(\.\.\.)?req\.(body|query)/],
  ['request data is stored unchecked', /insertOne\(\{?\s*(\.\.\.)?req\.body/],
  ['loads a URL from the request', /fetch\(\s*req\./],
  ['redirects to a place from the request', /redirect\((String\()?req\./],
  ['request data in a file path', /(path\.join|readFile|createReadStream)\([^;]*req\.(params|query|body)/],
  ['runs text as code', /\beval\(|new Function\(|child_process.*\bexec\(/],
  ['shows internal details', /send\(.*\.stack|json\(.*\.stack/],
  ['weak random number for a secret', /(token|secret|otp|code|sid|session)\w*\s*=.*Math\.random/i],
  ['TLS check switched off', /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/],
];
const root = process.argv[2] ?? 'src';
let found = 0;
for (const name of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
  if (!/\.(ts|tsx|js|mjs|cjs)$/.test(name) || /(^|[\\/])(node_modules|dist)[\\/]/.test(name)) continue;
  const file = path.join(root, name).replaceAll('\\', '/');
  readFileSync(path.join(root, name), 'utf8').split('\n').forEach((line, i) => {
    for (const [title, pattern] of RULES) if (pattern.test(line)) { found++; console.log(`${file}:${i + 1}  ${title}`); }
  });
}
console.log(`${found} places to look at`);
process.exitCode = found > 0 ? 1 : 0;
