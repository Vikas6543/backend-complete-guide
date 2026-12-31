# Module 8: Real-Time Applications

> **Status: written.** All code in `code/` is type-checked, tested and has been run on Node.js 24, with two chat servers, a real Redis-compatible server and a real MongoDB. Not run: a load balancer, thousands of connections, and the React sketch in Lesson 14.

- **Phase:** 3 (Architecture and integrations)
- **Estimated time:** 20 hours
- **Prerequisites:** Modules 5 and 7

You have probably used Socket.IO in a frontend. A chat that works on your laptop takes an hour. A chat in which no message is lost, doubled or shown to the wrong person, while phones enter tunnels and servers restart, is an engineering task. That second chat is what you build here, and it is a common interview topic.

## Outcomes

1. Choose between polling, Server-Sent Events and WebSockets, and give reasons.
2. Explain what happens on the wire.
3. Secure connections: origin, token, membership, limits, and permission that ends.
4. Guarantee order, and handle duplicates and gaps.
5. Show online status correctly, even after a crash.
6. Run several servers behind a load balancer, and deploy without a reconnect storm.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Why HTTP is not enough](theory.md#lesson-1-why-http-is-not-enough) | – |
| 2 | [WebSockets](theory.md#lesson-2-websockets) | [01-handshake.ts](code/src/examples/01-handshake.ts) |
| 3 | [A robust WebSocket server](theory.md#lesson-3-a-robust-websocket-server) | [price-feed.ts](code/src/ws/price-feed.ts) |
| 4 | [Server-Sent Events](theory.md#lesson-4-server-sent-events) | [sse.ts](code/src/sse/sse.ts) |
| 5 | [Real-time notifications](theory.md#lesson-5-real-time-notifications) | [notification-feed.ts](code/src/sse/notification-feed.ts) |
| 6 | [Socket.IO](theory.md#lesson-6-socketio) | [events.ts](code/src/chat/events.ts) |
| 7 | [Authentication and authorization](theory.md#lesson-7-authentication-and-authorization) | [chat-server.ts](code/src/chat/chat-server.ts) |
| 8 | [Chat architecture](theory-chat.md#lesson-8-chat-architecture) | [chat-store.ts](code/src/chat/chat-store.ts) |
| 9 | [Order, duplicates and gaps](theory-chat.md#lesson-9-order-duplicates-and-gaps) | [chat-store.ts](code/src/chat/chat-store.ts), [chat-client.ts](code/src/client/chat-client.ts) |
| 10 | [Rooms](theory-chat.md#lesson-10-rooms) | [chat-server.ts](code/src/chat/chat-server.ts) |
| 11 | [Online status](theory-chat.md#lesson-11-online-status) | [presence.ts](code/src/chat/presence.ts) |
| 12 | [Typing indicators and read receipts](theory-chat.md#lesson-12-typing-indicators-and-read-receipts) | [chat-server.ts](code/src/chat/chat-server.ts) |
| 13 | [Scaling WebSockets](theory-chat.md#lesson-13-scaling-websockets) | [world.ts](code/src/dev/world.ts) |
| 14 | [Using it in React](theory-chat.md#lesson-14-using-it-in-react) | [chat-client.ts](code/src/client/chat-client.ts) |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md) → **[Project 3](../projects/realtime-chat/README.md)**

## Setup

You need a Redis program, as in [Module 7](../07-redis-caching/README.md#setup). Tests and demo start their own temporary Redis and MongoDB.

```bash
cd code
npm install
npm test
npm run demo
npm run dev     # a chat server on port 3000 for your own React client; prints two tokens
```

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node --import tsx src/demo.ts
node --import tsx --test test/chat.test.ts
```

## Further reading

- [MDN: WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) and [Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
- [Socket.IO: delivery guarantees](https://socket.io/docs/v4/delivery-guarantees) and [adapters](https://socket.io/docs/v4/adapter/)
- [OWASP: WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)

## Before Module 9

Build **[Project 3](../projects/realtime-chat/README.md)** now, or after Module 9. You are ready when you can explain how the client notices that a message is missing, and why that alone is not enough after a reconnect.

[Previous: Module 7](../07-redis-caching/README.md) · [Next: Module 9](../09-advanced-backend/README.md) · [Roadmap](../ROADMAP.md)
