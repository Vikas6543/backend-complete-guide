import { randomBytes, randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp, type AppDeps } from '../src/app.ts';
import { defineAuthModels } from '../src/auth/auth.models.ts';
import type { Mail } from '../src/auth/mailer.ts';
import type { Role } from '../src/auth/permissions.ts';
import { loadConfig } from '../src/config.ts';
import { createLogger } from '../src/logger.ts';

export const ORIGIN = 'https://shop.example';
export const PASSWORD = 'correct horse battery';

export async function startServer() {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const open: mongoose.Connection[] = [];
  return {
    async context(env: NodeJS.ProcessEnv = {}, deps: Partial<AppDeps> = {}) {
      const db = await mongoose.createConnection(mongo.getUri(), { dbName: `t_${randomUUID().slice(0, 8)}`, autoIndex: false }).asPromise();
      open.push(db);
      const mails: Mail[] = [];
      const config = loadConfig({
        NODE_ENV: 'test', APP_URL: ORIGIN, CORS_ORIGINS: ORIGIN, MONGODB_URI: 'mongodb://unused', RATE_LIMIT_PER_MINUTE: '100000', AUTH_RATE_LIMIT_PER_MINUTE: '100000',
        JWT_SECRET: randomBytes(32).toString('base64'), DATA_KEY: randomBytes(32).toString('base64'), ...env,
      });
      const app = createApp({ config, logger: createLogger('silent'), db, mailer: { async send(m) { mails.push(m); } }, ...deps });
      const models = defineAuthModels(db);
      await Promise.all(Object.values(models).map((m: mongoose.Model<never>) => m.createIndexes()));

      const post = (path: string, body: object = {}, headers: Record<string, string> = {}) =>
        request(app).post(`/v1/auth${path}`).set({ origin: ORIGIN, ...headers }).send(body);
      const lastMail = (to: string) => mails.filter((m) => m.to === to).at(-1);
      const cookieOf = (res: request.Response) => {
        const line = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('__Secure-refresh='));
        return line?.split(';')[0] ?? '';
      };
      const signUp = async (email = `${randomUUID().slice(0, 8)}@example.com`, role: Role = 'customer') => {
        const { body } = await post('/register', { email, name: 'Test', password: PASSWORD }).expect(202);
        const code = /\d{6}/.exec(lastMail(email)?.text ?? '')?.[0] ?? '';
        const res = await post('/register/confirm', { registrationId: body.data.registrationId, code }).expect(200);
        const id: string = res.body.data.user.id;
        if (role !== 'customer') await models.users.updateOne({ _id: id }, { $set: { role } });
        return { id, email, cookie: cookieOf(res), bearer: { authorization: `Bearer ${res.body.data.accessToken}` } };
      };
      return { app, db, models, mails, post, lastMail, cookieOf, signUp };
    },
    async stop() {
      await Promise.all(open.map((db) => db.close()));
      await mongo.stop();
    },
  };
}
export type TestServer = Awaited<ReturnType<typeof startServer>>;
