// npm run ex src/05-child-process.ts
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';

const run = promisify(execFile);

// execFile passes arguments directly. No shell means no shell injection.
const userInput = 'report.txt; echo hacked';
const { stdout } = await run(process.execPath, ['-e', 'console.log("argument:", process.argv[1])', userInput]);
console.log(stdout.trim());

// spawn streams output, so it suits long-running or chatty programs.
const child = spawn(process.execPath, ['-e', 'for (let i = 1; i <= 3; i++) console.log("line " + i)'], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
const closed = once(child, 'close');
for await (const line of createInterface({ input: child.stdout })) console.log('child says:', line);
const [code] = await closed;
console.log('exit code:', code);

// Always set a timeout for programs you do not control.
try {
  await run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeout: 300 });
} catch (error) {
  console.log('killed after timeout:', (error as { killed?: boolean }).killed);
}
