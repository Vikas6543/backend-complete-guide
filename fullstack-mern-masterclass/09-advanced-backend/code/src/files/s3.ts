import { createHash, createHmac } from 'node:crypto';
import { HttpError, NoAnswerError } from '../resilience/http-client.ts';

export interface S3Config { accessKeyId: string; secretAccessKey: string; region: string; bucket: string; /** Another host, for example a local MinIO. */ endpoint?: string }
export interface PresignInput { method: 'GET' | 'PUT' | 'HEAD' | 'DELETE'; key: string; expiresSeconds: number; /** The client must send exactly these. */ headers?: Record<string, string>; now?: Date }

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();
const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * A URL that allows ONE action on ONE file for a short time (AWS Signature V4).
 * No request is sent: it is only a calculation with the secret key. In your
 * project use @aws-sdk/s3-request-presigner. This shows what it does.
 */
export function presign(config: S3Config, { method, key, expiresSeconds, headers = {}, now = new Date() }: PresignInput): string {
  const base = new URL(config.endpoint ?? `https://${config.bucket}.s3.${config.region}.amazonaws.com`);
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, ''); // 20130524T000000Z
  const day = time.slice(0, 8);
  const scope = `${day}/${config.region}/s3/aws4_request`;
  const signed = Object.entries({ ...headers, host: base.host }).map(([name, value]) => [name.toLowerCase(), value.trim()] as const).sort(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([name]) => name).join(';');
  const path = `/${key.split('/').map(encode).join('/')}`;
  const query = Object.entries({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${config.accessKeyId}/${scope}`, 'X-Amz-Date': time,
    'X-Amz-Expires': String(expiresSeconds), 'X-Amz-SignedHeaders': names,
  }).map(([name, value]) => `${encode(name)}=${encode(value)}`).sort().join('&');

  const request = [method, path, query, ...signed.map(([name, value]) => `${name}:${value}`), '', names, 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', time, scope, sha256(request)].join('\n');
  const signingKey = ['aws4_request', 's3', config.region, day].reduceRight<Buffer | string>((k, part) => hmac(k, part), `AWS4${config.secretAccessKey}`);
  return `${base.origin}${path}?${query}&X-Amz-Signature=${hmac(signingKey, toSign).toString('hex')}`;
}

/** What the upload service needs. S3, Cloudflare R2, MinIO or a fake can provide it. */
export interface ObjectStore {
  uploadUrl(key: string, type: string, size: number): string;
  downloadUrl(key: string): string;
  size(key: string): Promise<number | null>;
  start(key: string, bytes: number): Promise<Buffer>;
  delete(key: string): Promise<void>;
}
export function createS3Store(config: S3Config): ObjectStore {
  const call = async (method: PresignInput['method'], key: string, headers: Record<string, string> = {}) => {
    let res: Response;
    try { res = await fetch(presign(config, { method, key, expiresSeconds: 60 }), { method, headers, signal: AbortSignal.timeout(10_000) }); } catch (cause) { throw new NoAnswerError('No answer from storage', { cause }); }
    if (!res.ok && res.status !== 404) throw new HttpError(res.status, await res.text());
    return res;
  };
  return {
    uploadUrl: (key, type, size) => presign(config, { method: 'PUT', key, expiresSeconds: 300, headers: { 'content-type': type, 'content-length': String(size) } }),
    downloadUrl: (key) => presign(config, { method: 'GET', key, expiresSeconds: 300 }),
    async size(key) { const res = await call('HEAD', key); return res.status === 404 ? null : Number(res.headers.get('content-length')); },
    async start(key, bytes) { return Buffer.from(await (await call('GET', key, { range: `bytes=0-${bytes - 1}` })).arrayBuffer()); },
    async delete(key) { await call('DELETE', key); },
  };
}
