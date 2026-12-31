// npm run ex src/examples/02-jwt.ts
import { randomBytes } from 'node:crypto';
import { decodeJwt } from 'jose';
import { AccessTokens } from '../auth/access-token.ts';

const tokens = new AccessTokens(randomBytes(32));
const token = await tokens.sign({ userId: 'u1', sessionId: 's1', role: 'customer' });
const [header, payload, signature] = token.split('.') as [string, string, string];
console.log('anyone can read it:', decodeJwt(token));

const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), role: 'admin' })).toString('base64url');
await tokens.verify(`${header}.${edited}.${signature}`).catch((e: Error) => console.log('edited payload:', e.message));

const none = Buffer.from('{"alg":"none","typ":"at+jwt"}').toString('base64url');
await tokens.verify(`${none}.${edited}.`).catch((e: Error) => console.log('alg none:', e.message));
