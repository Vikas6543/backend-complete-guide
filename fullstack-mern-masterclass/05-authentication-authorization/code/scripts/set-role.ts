// Creates the first admin: npm run set-role -- you@example.com admin
import mongoose from 'mongoose';
import { defineAuthModels } from '../src/auth/auth.models.ts';
import { ROLES, type Role } from '../src/auth/permissions.ts';
import { loadConfig } from '../src/config.ts';
import { connectDatabase } from '../src/lib/db.ts';

const [email, role] = process.argv.slice(2);
if (!email || !ROLES.includes(role as Role)) throw new Error(`Usage: set-role <email> <${ROLES.join('|')}>`);
await connectDatabase(mongoose.connection, loadConfig());
try {
  const { matchedCount } = await defineAuthModels(mongoose.connection).users.updateOne({ email: email.toLowerCase() }, { $set: { role: role as Role } });
  console.log(matchedCount ? `${email} is now ${role}` : 'No such user. Register first.');
} finally {
  await mongoose.disconnect();
}
