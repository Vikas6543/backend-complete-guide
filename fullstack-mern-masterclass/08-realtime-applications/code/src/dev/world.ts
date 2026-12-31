import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Tokens } from '../auth.ts';
import { ChatServer, type ChatServerOptions } from '../chat/chat-server.ts';
import { ChatStore } from '../chat/chat-store.ts';
import { connectForWaiting } from '../redis.ts';
import { NotificationFeed } from '../sse/notification-feed.ts';
import { notificationStream } from '../sse/sse.ts';
import { startTempRedis } from './temp-redis.ts';

/** Redis, MongoDB and as many chat servers as you like, for the demo and the tests. */
export async function startWorld(onError: (error: unknown) => void) {
  const [redisServer, mongoServer] = await Promise.all([startTempRedis(), MongoMemoryReplSet.create({ replSet: { count: 1 } })]);
  const mongo = await new MongoClient(mongoServer.getUri()).connect();
  const store = new ChatStore(mongo, 'chat');
  await store.createIndexes();
  const tokens = new Tokens('development-only-secret-of-32-characters');
  const offline: { userId: string; text: string }[] = [];
  const stops: (() => Promise<void>)[] = [];

  async function startServer(over: Partial<ChatServerOptions> = {}, port = 0) {
    const redis = connectForWaiting(redisServer.url, onError);
    const [chatSubscriber, feedSubscriber] = [redis.duplicate(), redis.duplicate()];
    for (const s of [chatSubscriber, feedSubscriber]) s.on('error', onError);
    const feed = new NotificationFeed(redis, feedSubscriber);
    const app = express();
    app.disable('x-powered-by');
    app.get('/notifications/stream', notificationStream({ feed, tokens, onError }));
    const chat = new ChatServer({
      store, tokens, redis, subscriber: chatSubscriber, allowedOrigins: ['http://localhost:5173'], http: app, onError,
      onOfflineMessage: async (userId, message) => { offline.push({ userId, text: message.text }); await feed.push(userId, { title: `${message.senderId}: ${message.text}`, link: `/chat/${message.conversationId}` }); },
      ...over,
    });
    chat.http.listen(port, '127.0.0.1');
    await once(chat.http, 'listening');
    let stopped = false;
    const stop = async () => {
      if (stopped) return;
      stopped = true;
      chat.http.closeAllConnections();
      await chat.close();
      // quit() lets commands on the way finish. disconnect() would make them fail.
      await Promise.all([redis, chatSubscriber, feedSubscriber].map((c) => c.quit().catch(() => c.disconnect())));
    };
    stops.push(stop);
    return { chat, feed, redis, url: `http://127.0.0.1:${(chat.http.address() as AddressInfo).port}`, stop };
  }
  return {
    store, tokens, offline, startServer, redisUrl: redisServer.url,
    async stop() { await Promise.all(stops.map((s) => s())); await mongo.close(); await Promise.all([redisServer.stop(), mongoServer.stop()]); },
  };
}
