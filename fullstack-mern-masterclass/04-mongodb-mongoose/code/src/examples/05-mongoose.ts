// npm run ex src/examples/05-mongoose.ts
import { Schema, type Types } from 'mongoose';
import { lesson } from '../lib/lesson-db.ts';

interface User { email: string; age: number; nickname?: string }
interface Post { title: string; author: Types.ObjectId }

await lesson(async ({ db, commands }) => {
  const userSchema = new Schema<User>({
    email: { type: String, required: true, lowercase: true, trim: true },
    age: { type: Number, min: 18 },
    nickname: String,
  });
  let saveHooks = 0;
  userSchema.pre('save', async function () { saveHooks++; });
  const Users = db.model<User>('User', userSchema);
  const Posts = db.model<Post>('Post', new Schema<Post>({ title: String, author: { type: Schema.Types.ObjectId, ref: 'User' } }));

  const user = await Users.create({ email: '  ASHA@Example.com ', age: 30 });
  console.log('setters ran:', user.email, '| save hooks:', saveHooks);
  await Users.create({ email: 'x@example.com', age: 5 }).catch((e: Error) => console.log('create:', e.message));

  // Updates skip save hooks, and skip validators unless you ask.
  await Users.updateOne({ _id: user._id }, { age: 5 });
  console.log('updateOne stored age', (await Users.findById(user._id))?.age, '| save hooks still:', saveHooks);
  await Users.updateOne({ _id: user._id }, { age: 6 }, { runValidators: true }).catch((e: Error) => console.log('runValidators:', e.message));

  const users = await Users.create(Array.from({ length: 20 }, (_, i) => ({ email: `u${i}@example.com`, age: 20 })));
  await Posts.create(users.map((u, i) => ({ title: `Post ${i}`, author: u._id })));
  const count = async (label: string, work: () => Promise<unknown>) => {
    commands.length = 0;
    await work();
    console.log(`${label}: ${commands.filter((c) => c === 'find').length} queries`);
  };
  await count('N+1 loop', async () => { for (const p of await Posts.find()) await Users.findById(p.author); });
  await count('populate', () => Posts.find().populate('author', 'email'));

  const doc = await Posts.findOne().orFail();
  const plain = await Posts.findOne().orFail().lean();
  console.log('hydrated has save():', typeof doc.save, '| lean has save():', typeof (plain as { save?: unknown }).save);
});
