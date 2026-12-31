// A real MongoDB replica set for local learning, with nothing to install.
// Data disappears when you stop it.
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const db = await MongoMemoryReplSet.create({ replSet: { name: 'rs0', count: 1 }, instanceOpts: [{ port: 27018 }] });
console.log('MongoDB is ready: mongodb://127.0.0.1:27018/shop?replicaSet=rs0  (Ctrl+C to stop)');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => db.stop().then(() => process.exit(0)));
