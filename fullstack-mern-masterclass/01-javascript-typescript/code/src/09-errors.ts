// npm run ex src/09-errors.ts
import { AppError, toAppError } from './lib/errors.ts';

async function queryDatabase(): Promise<never> {
  throw new Error('ECONNREFUSED 10.0.3.17:27017');
}

async function getOrder(id: string) {
  if (!id.startsWith('o')) throw new AppError('NOT_FOUND', `Order ${id} does not exist`);
  return queryDatabase();
}

for (const id of ['x1', 'o1']) {
  try {
    await getOrder(id);
  } catch (error) {
    const appError = toAppError(error);
    console.log('client sees:', appError.status, { code: appError.code, message: appError.message });
    if (appError.cause) console.log('log keeps: ', (appError.cause as Error).message);
  }
}

// return vs return await inside try/catch
const fail = async () => { throw new Error('boom'); };
const missesIt = async () => { try { return fail(); } catch { return 'caught'; } };
const catchesIt = async () => { try { return await fail(); } catch { return 'caught'; } };
console.log('return:      ', await missesIt().catch(() => 'escaped the try block'));
console.log('return await:', await catchesIt());
