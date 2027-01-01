// DANGER: full of security holes on purpose. Only for the lab on your own computer.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import express, { type Express } from 'express';
import type { Db } from 'mongodb';
import type { Order, Review, User } from './data.ts';

export function createVulnerableApp(db: Db, folder: string): Express {
  const app = express();
  const users = db.collection<User>('users');
  const sessions = new Map<string, string>();
  let counter = 1000;
  app.use(express.json(), express.urlencoded({ extended: true }));
  const me = (cookie = '') => sessions.get(/sid=(\w+)/.exec(cookie)?.[1] ?? '');

  app.post('/login', async (req, res) => {
    const user = await users.findOne({ email: req.body.email, password: req.body.password }); // 1. operators, 2. plain text
    if (!user) return void res.status(401).send('wrong');
    const sid = String(++counter); // 3. can be guessed
    sessions.set(sid, user._id);
    res.setHeader('set-cookie', `sid=${sid}`); // 4. no HttpOnly, Secure, SameSite
    res.json(user); // 5. sends the password back
  });
  app.get('/orders/:id', async (req, res) => { res.json(await db.collection<Order>('orders').findOne({ _id: req.params.id })); }); // 6. whose order?
  app.patch('/me', async (req, res) => { // 7. every field may be changed
    await users.updateOne({ _id: me(req.headers.cookie)! }, { $set: req.body });
    res.json(await users.findOne({ _id: me(req.headers.cookie)! }));
  });
  app.post('/me/email', async (req, res) => { // 8. any website can send this form
    await users.updateOne({ _id: me(req.headers.cookie)! }, { $set: { email: req.body.email } });
    res.send('changed');
  });
  app.post('/reviews', async (req, res) => { await db.collection<Review>('reviews').insertOne({ ...req.body }); res.send('ok'); });
  app.get('/products/:id', async (req, res) => { // 9. text becomes HTML
    const reviews = await db.collection<Review>('reviews').find({ productId: req.params.id }).toArray();
    res.send(`<h1>Keyboard</h1>${reviews.map((r) => `<p>${r.text} <a href="${r.link}">${r.author}</a></p>`).join('')}`);
  });
  app.get('/invoices/:name', async (req, res) => { res.send(await readFile(path.join(folder, 'invoices', req.params.name), 'utf8')); }); // 10. ../
  app.post('/import-image', async (req, res) => { res.send(await (await fetch(req.body.url)).text()); }); // 11. loads anything
  app.get('/continue', (req, res) => { res.redirect(String(req.query['to'])); }); // 12. leads anywhere
  app.use(((error, _req, res, _next) => { res.status(500).send(error.stack); }) as express.ErrorRequestHandler); // 13. shows internals
  return app;
}
