import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from 'mongodb';

export interface User { _id: string; email: string; password: string; role: 'customer' | 'admin'; name: string }
export interface Order { _id: string; userId: string; item: string; address: string }
export interface Review { productId: string; author: string; text: string; link: string }

export const hash = (password: string, salt = randomBytes(16).toString('hex')) => `${salt}.${scryptSync(password, salt, 32).toString('hex')}`;
export const matches = (password: string, stored: string) => timingSafeEqual(Buffer.from(hash(password, stored.split('.')[0])), Buffer.from(stored));

/** Two customers, one administrator, an order, and a folder with invoices. */
export async function prepare(db: Db, secure: boolean): Promise<string> {
  const pw = (p: string) => (secure ? hash(p) : p); // the vulnerable shop stores plain text
  await db.collection<User>('users').insertMany([
    { _id: 'asha', email: 'asha@example.com', password: pw('asha-password-1'), role: 'customer', name: 'Asha' },
    { _id: 'eve', email: 'eve@example.com', password: pw('eve-password-1'), role: 'customer', name: 'Eve' },
    { _id: 'admin', email: 'admin@example.com', password: pw('only-the-admin-knows'), role: 'admin', name: 'Admin' },
  ]);
  await db.collection<Order>('orders').insertOne({ _id: '1001', userId: 'asha', item: 'Keyboard', address: '12 Lake Road, Pune' });
  const folder = await mkdtemp(path.join(tmpdir(), 'course-lab-'));
  await mkdir(path.join(folder, 'invoices'));
  await writeFile(path.join(folder, 'invoices', 'sample.txt'), 'Sample invoice');
  await writeFile(path.join(folder, 'database.env'), 'DB_PASSWORD=hunter2');
  return folder;
}
