// node examples/02-ssrf-addresses.ts
// Different ways to write "your own computer" or "the internal network".
import { safeFetch } from '../src/network/safe-fetch.ts';

for (const url of [
  'https://127.0.0.1/', 'https://localhost/', 'https://2130706433/', 'https://0x7f.1/', 'https://[::1]/', 'https://[::ffff:10.0.0.5]/',
  'https://169.254.169.254/latest/meta-data/', 'http://example.com/', 'https://example.com:6379/', 'https://shop.example@10.0.0.5/', 'file:///etc/passwd',
]) {
  const result = await safeFetch(url).then(() => 'LOADED', (e: Error) => `${e.constructor.name}: ${e.message}`);
  console.log(url.padEnd(44), (URL.parse(url)?.hostname ?? '').padEnd(20), result);
}
