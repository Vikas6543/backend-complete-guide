# Module 8: practical examples

Run from the `code` folder.

| Command | Shows |
| --- | --- |
| `npm run ex src/examples/01-handshake.ts` | The WebSocket protocol without a library |
| `npm run demo` | Two chat servers, a broken connection, presence |
| `npm run dev` | A server for your own client |

## The demo

Asha is connected to server 1, Ravi to server 2, and Meena is offline:

```text
ravi sees: asha is online
ravi sees: asha is typing...
ravi has:  1:hello from server 1
meena is offline, so a push message is created: [ 'hello from server 1' ]
ravi has:  1:hello from server 1  2:are you there?  3:hello??  (after reconnecting)
ravi sees: asha is offline
```

Before line 5, Ravi's connection is cut, and Asha writes two messages meanwhile. Ravi's client reconnects by itself, asks for everything after number 1, and has the complete conversation.

## Events

| Client sends | Data | Answer |
| --- | --- | --- |
| `message:send` | `conversationId`, `clientId` (UUID), `text` | The stored message with `seq` |
| `message:sync` | `conversationId`, `after` | Up to 100 messages, and `more` |
| `message:read` | `conversationId`, `seq` | `null` |
| `presence:get` | `conversationId` | `online`: user IDs |
| `typing` | `conversationId`, `active` | None |

| Server sends | When |
| --- | --- |
| `message`, `read`, `typing`, `presence` | Something happened in one of your conversations |
| `conversation:added`, `conversation:removed` | Your membership changed |

Errors: `INVALID`, `NOT_FOUND`, `RATE_LIMITED`, `INTERNAL`. "Not a member" and "does not exist" give the same answer on purpose.

## Reading guide

1. [events.ts](code/src/chat/events.ts). The contract between server and client.
2. [chat-store.ts](code/src/chat/chat-store.ts), `addMessage`. Look for: number, permission, duplicate.
3. [chat-server.ts](code/src/chat/chat-server.ts), from `#connected` downwards. Why is `await joined` in only one handler?
4. [chat-client.ts](code/src/client/chat-client.ts). Three rules in the comment, one method for each.
5. [chat.test.ts](code/test/chat.test.ts) and [client.test.ts](code/test/client.test.ts). Every test is a sentence that a customer could complain about.

<details><summary>Answer to 3</summary>Only "sync" promises completeness. Sending stores the message in any case. If the sender's own room is not joined yet, the acknowledgement still contains the message.</details>

## Looking at a real connection

In the browser's developer tools, choose *Network*, filter *WS* (or *Socket*), select the connection and open *Messages*. With Socket.IO you will see short texts such as `42["message",{…}]`. The `4` means "message" for the transport layer, the `2` means "event" for Socket.IO. `2` and `3` alone are ping and pong.

For SSE there is an *EventStream* tab.

## Reading SSE with fetch

`EventSource` cannot send an `Authorization` header. This sketch, not covered by the tests, uses the package `eventsource-parser`:

```ts
const res = await fetch('/notifications/stream', { headers: { authorization: `Bearer ${token}`, ...(lastId && { 'last-event-id': lastId }) } });
const events = res.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream());
for await (const event of events) { lastId = event.id ?? lastId; show(event); }
```

With `fetch`, reconnecting becomes your task again. In older Safari versions a stream cannot be used with `for await`; use `getReader()` there.

[Next: exercises](exercises.md)
