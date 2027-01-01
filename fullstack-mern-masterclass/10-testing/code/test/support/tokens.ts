import { SignJWT } from 'jose';

export const JWT_SECRET = 'only-for-tests-only-for-tests-only-for-tests';
export const tokenFor = (userId: string, { expires = '5m', secret = JWT_SECRET } = {}): Promise<string> =>
  new SignJWT().setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setExpirationTime(expires).sign(new TextEncoder().encode(secret));
