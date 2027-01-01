// node examples/03-slow-regex.ts
// One short text can block the whole server.
const measure = (pattern: RegExp, text: string) => { const t = performance.now(); pattern.test(text); return `${(performance.now() - t).toFixed(1)} ms`; };
const risky = /^(\w+\s?)*$/;  // repetition inside a repetition
const safe = /^\w+(\s\w+)*\s?$/; // only one way to read each text
for (const length of [20, 24, 28]) {
  const text = `${'a'.repeat(length)}!`;
  console.log(`${length} letters and "!":  risky ${measure(risky, text).padStart(10)}   safe ${measure(safe, text)}`);
}
