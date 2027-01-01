import { lookup } from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

export class BlockedUrlError extends Error {}

// Addresses that the internet cannot reach, but our server can.
const INTERNAL = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], // includes 169.254.169.254, where clouds hand out credentials
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) INTERNAL.addSubnet(net, bits, 'ipv4');
// For IPv6 the other way round: only the public range is allowed.
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6');
const V6_WITH_V4_INSIDE = new BlockList(); // old tunnels that can lead to an internal IPv4 address
V6_WITH_V4_INSIDE.addSubnet('2002::', 16, 'ipv6');
V6_WITH_V4_INSIDE.addSubnet('2001::', 32, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !INTERNAL.check(address, 'ipv4');
  return family === 6 && PUBLIC_V6.check(address, 'ipv6') && !V6_WITH_V4_INSIDE.check(address, 'ipv6');
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  protocols?: readonly string[];
  ports?: readonly string[];
  /** Only for trying it out locally. */
  isAllowedAddress?: (address: string) => boolean;
}
export interface SafeResponse { status: number; type: string; body: Buffer }

/**
 * Loads a URL that a stranger has chosen. Checking the name beforehand is not
 * enough: it could point to another address a moment later (DNS rebinding). So
 * the address is checked at the moment of connecting, and exactly that one is used.
 */
export function safeFetch(input: string, options: SafeFetchOptions = {}): Promise<SafeResponse> {
  const { maxBytes = 5 * 1024 * 1024, timeoutMs = 5_000, protocols = ['https:'], ports = ['', '443'], isAllowedAddress = isPublicAddress } = options;
  const url = URL.parse(input); // also turns 0x7f.1 and 2130706433 into 127.0.0.1
  if (!url || !protocols.includes(url.protocol)) return Promise.reject(new BlockedUrlError('Protocol is not allowed'));
  if (url.username || url.password) return Promise.reject(new BlockedUrlError('Credentials in URLs are not allowed'));
  if (!ports.includes(url.port)) return Promise.reject(new BlockedUrlError('Port is not allowed'));
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isAllowedAddress(host)) return Promise.reject(new BlockedUrlError('Address is not allowed'));

  const checkedLookup: LookupFunction = (name, lookupOptions, done) => {
    lookup(name, { ...lookupOptions, all: true }, (error, addresses) => {
      if (error) return done(error, '', 0);
      // If one of several addresses is internal, something is wrong. Refuse all.
      if (addresses.length === 0 || !addresses.every((a) => isAllowedAddress(a.address))) return done(new BlockedUrlError('Address is not allowed'), '', 0);
      if (lookupOptions.all) return done(null, addresses);
      done(null, addresses[0]!.address, addresses[0]!.family);
    });
  };

  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.get(url, { lookup: checkedLookup, agent: false, signal: AbortSignal.timeout(timeoutMs) }, (response) => {
      const status = response.statusCode ?? 0;
      // A redirect could lead inside. Not followed: the caller must ask again with the new URL.
      if (status >= 300 && status < 400) { response.destroy(); return reject(new BlockedUrlError('Redirects are not followed')); }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length; // count ourselves: Content-Length can be missing or wrong
        if (size > maxBytes) return void response.destroy(new BlockedUrlError('Answer is too large'));
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ status, type: response.headers['content-type'] ?? '', body: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
  });
}
