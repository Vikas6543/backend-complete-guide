import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signParams, createImageUpload } from '../src/files/cloudinary.ts';
import { createS3Store, presign, type S3Config } from '../src/files/s3.ts';
import { UploadService } from '../src/files/upload.service.ts';
import { serve, setupMongo } from './helpers.ts';

const { newDb } = await setupMongo();
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(92)]);

test('our S3 signature equals the example in the AWS documentation', () => {
  const url = presign({ accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', bucket: 'examplebucket', endpoint: 'https://examplebucket.s3.amazonaws.com' },
    { method: 'GET', key: 'test.txt', expiresSeconds: 86_400, now: new Date('2013-05-24T00:00:00Z') });
  assert.equal(new URL(url).searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
});
test('our Cloudinary signature equals the example in its documentation', () => {
  const params = { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' };
  assert.equal(signParams(params, 'abcd', 'sha1'), 'bfd09f95f331f558cbd1320e67aa8d488770583e');
  assert.ok(!JSON.stringify(createImageUpload({ cloudName: 'c', apiKey: 'k', apiSecret: 'top-secret' }, 'p1')).includes('top-secret'));
});

/** A tiny S3: stores files, and checks each signature by calculating it again. */
async function setup() {
  const files = new Map<string, Buffer>();
  const url = await serve(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const chunk of req) parts.push(chunk as Buffer);
    const { pathname, searchParams: q } = new URL(req.url!, url);
    const headers = Object.fromEntries(q.get('X-Amz-SignedHeaders')!.split(';').filter((n) => n !== 'host').map((n) => [n, String(req.headers[n])]));
    const at = q.get('X-Amz-Date')!.replace(/(....)(..)(..)T(..)(..)(..)Z/, '$1-$2-$3T$4:$5:$6Z');
    const expected = presign(config, { method: req.method as 'GET', key: pathname.slice(1), expiresSeconds: Number(q.get('X-Amz-Expires')), headers, now: new Date(at) });
    if (new URL(expected).searchParams.get('X-Amz-Signature') !== q.get('X-Amz-Signature')) return void res.writeHead(403).end();
    if (req.method === 'PUT') { files.set(pathname, Buffer.concat(parts)); return void res.end(); }
    if (req.method === 'DELETE') { files.delete(pathname); return void res.writeHead(204).end(); }
    const file = files.get(pathname);
    if (!file) return void res.writeHead(404).end();
    if (req.method === 'HEAD') return void res.writeHead(200, { 'content-length': file.length }).end();
    const range = /bytes=0-(\d+)/.exec(req.headers.range ?? '');
    res.writeHead(range ? 206 : 200).end(range ? file.subarray(0, Number(range[1]) + 1) : file);
  });
  const config: S3Config = { accessKeyId: 'id', secretAccessKey: 'secret', region: 'ap-south-1', bucket: 'b', endpoint: url };
  const uploads = new UploadService(newDb(), createS3Store(config));
  const put = (u: { url: string }, body: Buffer, type = 'image/png') => fetch(u.url, { method: 'PUT', headers: { 'content-type': type }, body: new Uint8Array(body) }).then((r) => r.status);
  return { files, uploads, put };
}
test('begin, upload directly, finish, download', async () => {
  const { uploads, put } = await setup();
  const begun = await uploads.begin('asha', 'image/png', png.length);
  await assert.rejects(uploads.finish('asha', begun.id), { code: 'NOT_UPLOADED' });
  assert.equal(await put(begun, png), 200);
  await assert.rejects(uploads.finish('eve', begun.id), { code: 'NOT_FOUND' });
  const { url } = await uploads.finish('asha', begun.id);
  assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), png);
  assert.equal((await fetch(url.replace('asha', 'ravi'))).status, 403); // the URL is valid for one file only
});
test('the storage refuses another size or type; we refuse other content', async () => {
  const { uploads, put, files } = await setup();
  const begun = await uploads.begin('asha', 'image/png', 100);
  assert.equal(await put(begun, Buffer.alloc(5_000)), 403);
  assert.equal(await put(begun, png, 'text/html'), 403);
  assert.equal(await put(begun, Buffer.from('<script>'.padEnd(100))), 200);
  await assert.rejects(uploads.finish('asha', begun.id), { code: 'REJECTED' });
  assert.equal(files.size, 0);
});
test('abandoned uploads are removed, finished ones stay', async () => {
  const { uploads, put, files } = await setup();
  const [kept, left] = [await uploads.begin('asha', 'image/png', 100), await uploads.begin('asha', 'image/png', 100)];
  await put(kept, png); await put(left, png);
  await uploads.finish('asha', kept.id);
  assert.equal(await uploads.removeAbandoned(), 0);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await uploads.removeAbandoned(0), 1);
  assert.equal(files.size, 1);
});
