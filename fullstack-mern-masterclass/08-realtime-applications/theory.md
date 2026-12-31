# Module 8 theory, part 1: connections

Lessons 1 to 7. [Part 2](theory-chat.md) builds the chat and runs it on several servers.

Opening a real-time connection takes five lines. The work begins when connections break, and they break all the time: a lift, a tunnel, a sleeping laptop, your own deployment. This sentence guides the whole module:

> **The database is the truth. A socket only announces news. After every gap, ask the database.**

---

## Lesson 1: Why HTTP is not enough

**In simple terms.** HTTP is like sending letters: you ask, you get an answer. The server cannot write first. For chat, live prices or "your order is on its way", the server must speak without being asked.

| Method | How | Delay | Cost |
| --- | --- | --- | --- |
| Polling | Ask every N seconds | Up to N seconds | Many empty answers |
| Long polling | The server holds the request until there is news | Small | One waiting request per client, new request after each event |
| **Server-Sent Events** | One HTTP answer that never ends | Small | One connection; server to client only |
| **WebSocket** | Own protocol on one connection | Small | One connection; both directions |

**Do not dismiss polling.** For "is the export ready?", asking every five seconds is simple, works everywhere, needs no new infrastructure and survives every restart. With an `ETag`, most answers are empty.

```mermaid
flowchart TD
  A{Must it be faster than<br/>about 10 seconds?} -->|no| P[Polling]
  A -->|yes| B{Does the client send<br/>often as well?}
  B -->|no| S[Server-Sent Events]
  B -->|yes| W[WebSocket or Socket.IO]
```

*WebRTC* is something else: it connects browsers directly, for audio, video and files. It still needs a server so that they can find each other. *WebTransport* is newer and based on HTTP/3; check browser support before using it.

**Interview check.** A dashboard shows sales figures and refreshes every 30 seconds. Would you use WebSockets?

---

## Lesson 2: WebSockets

**In simple terms.** A phone call. After "hello", both sides may talk at any time until someone hangs up.

It starts as an HTTP request:

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  B->>S: GET /chat, Upgrade: websocket, Sec-WebSocket-Key
  S-->>B: 101 Switching Protocols, Sec-WebSocket-Accept
  Note over B,S: The same TCP connection, now with frames
  B->>S: frame "hi"
  S->>B: frame
  S->>B: frame
  B->>S: ping / pong
  B->>S: close 1000
```

[01-handshake.ts](code/src/examples/01-handshake.ts) does this by hand, without a library. A real frame looks like this:

```text
frame:    818295a6087dfdcf | type: 1 | length: 2 | text: hi
```

`81` = final text frame, `82` = masked with length 2, four bytes of mask, two bytes of text. That is 6 bytes of overhead from the client and 2 from the server, while an HTTP request often has several hundred bytes of headers.

**WebSocket compared with HTTP**

| | HTTP | WebSocket |
| --- | --- | --- |
| Who starts | Client | Both |
| State | None: any server can answer | The connection lives on *one* server |
| Status codes, caching, retries | Yes | No, build them yourself |
| Load balancing | Per request | Per connection |
| Permission check | At each request | Once at the start, unless you repeat it |
| Tools: logs, tracing, CDN | Excellent | Little |

So use WebSockets *in addition to* your HTTP API, not instead of it. Loading a list or uploading a file remains HTTP.

**Interview check.** Describe the WebSocket handshake. What is `Sec-WebSocket-Accept` for? *(It proves that the server understood the protocol. It is not authentication.)*

---

## Lesson 3: A robust WebSocket server

[price-feed.ts](code/src/ws/price-feed.ts) sends live prices with the small [`ws`](https://github.com/websockets/ws) library. Five things are missing in most tutorials:

**1. Check `Origin`.** CORS does *not* apply to WebSockets. Any website can open a connection to your server from a visitor's browser, *including the visitor's cookies*. This attack is called *cross-site WebSocket hijacking*. Compare `Origin` with a list. If the login does not depend on cookies, the attack does not work either, but check anyway.

**2. Find dead connections.** When a phone enters a tunnel, no "goodbye" is sent. For the server, the connection looks healthy for many minutes. So send a ping every 30 seconds. Whoever has not answered by the next one is removed.

**3. Limit the size.** The default of `ws` allows messages of 100 MB. We set 4 KB.

**4. Watch slow clients.** `ws.send()` never blocks. If the phone reads slowly, the data waits in *your* memory: 1,000 slow clients can stop the server. `bufferedAmount` tells how much is waiting. What to do then depends on the data:

| Data | Slow client |
| --- | --- |
| Prices, positions, typing | Skip. A newer value follows |
| Chat messages | Disconnect. The client reconnects and asks for what it missed |

**5. Check every message.** Data from a socket is as untrusted as a request body. `JSON.parse` in a handler without `try` stops the whole process, and with it all other users' connections.

**Close codes** are the status codes of WebSockets: 1000 normal, 1001 server is going away, 1006 lost without goodbye (never sent, only reported), 1008 rule violated, 1009 too big. Your own codes start at 4000.

**Try it.** Remove the `Origin` check and run the tests.

**Interview check.** Why is a heartbeat needed, although TCP is a reliable protocol?

---

## Lesson 4: Server-Sent Events

**In simple terms.** A radio programme over normal HTTP. The answer simply does not end:

```text
retry: 3000

id: 1767600000000-0
event: notification
data: {"title":"Your order was shipped","link":"/orders/o1"}

: still here
```

Lines starting with `:` are comments, used here as a heartbeat. An empty line ends an event.

**Its best feature is built in:** the browser reconnects by itself and sends the last ID it received as `Last-Event-ID`. The server continues from there. With WebSockets you build this yourself.

| | SSE | WebSocket |
| --- | --- | --- |
| Direction | Server to client | Both |
| Reconnecting and continuing | Built in | Your work |
| Works with proxies, HTTP/2, your middleware | Yes | Needs support for upgrades |
| Binary data | No | Yes |
| Own headers in the browser | Not with `EventSource` | Not at all |

SSE is the better choice for notifications, progress bars, live dashboards, and the word-by-word answers of AI models.

**Practical traps**

- **Buffering.** A proxy or compression collects small pieces, and nothing arrives. Send `X-Accel-Buffering: no` and `Cache-Control: no-transform`. Do not use the `compression` middleware on this route.
- **HTTP/1.1 allows only six connections per domain** in a browser. Six open tabs, and the seventh page hangs. Use HTTP/2.
- **Login.** `EventSource` cannot send an `Authorization` header. Use a cookie, or read the stream with `fetch`. Do not put the token into the URL, because URLs are logged.
- **Clean up** on `close`: timers and subscriptions. Otherwise each visit leaks memory.

**Interview check.** Why do AI chat products often use SSE and not WebSockets?

---

## Lesson 5: Real-time notifications

A notification has two parts: a *stored* entry ("you have 3 unread") and a *live* hint. If you only send, a user who was offline never sees it.

[notification-feed.ts](code/src/sse/notification-feed.ts):

```mermaid
flowchart LR
  P[push] -->|1. store| ST[(Redis stream<br/>feed:asha)]
  P -->|2. publish: look again| PS{{Pub/Sub}}
  PS --> S1[server 1] & S2[server 2]
  S2 -->|3. read after the last ID| ST
  S2 -->|4. SSE| C[Asha's browser]
```

**Notice step 2.** The Pub/Sub message contains no data. It only says "look again". If it is lost, the next one, or the next reconnect, repairs everything, because the reader always continues from its last ID. This pattern, *store, then hint*, is useful in many places.

**A race that nearly everybody gets wrong:**

| Order | Result |
| --- | --- |
| Read the history, then subscribe | An event in between is lost |
| **Subscribe, then read the history** | An event in between may be seen twice, so continue from the ID |

While writing this module, a deliberately wrong version passed the first five tests, although one of them sends 80 events during opening. The race is that rare. Only a test that pushes an event at exactly the worst moment finds it. See the last test in [sse.test.ts](code/test/sse.test.ts).

**Limits.** We keep about 100 entries. A client that was away longer gets a `reset` event and loads the list through the normal API.

**Channels.** The browser is open: SSE or socket. The browser is closed: web push or mobile push. Important and not read: email. Send that from a queue (Module 7), and check again just before sending whether the user has read it meanwhile.

**Interview check.** How do you guarantee that a user sees each notification, even after two days offline?

---

## Lesson 6: Socket.IO

**In simple terms.** WebSocket is a pipe. Socket.IO is a messaging system on top of it.

| Feature | What it replaces |
| --- | --- |
| Named events and data | Your own `{ type, … }` format |
| Acknowledgements | Matching answers to questions |
| Rooms | Your own lists of connections |
| Reconnecting with growing, random delay | Your own timer |
| Heartbeat | Ping and pong |
| Adapters | Your own Pub/Sub between servers |
| Long polling as a fallback | Rarely needed today |

**It is not a WebSocket server.** It has its own protocol, so a plain WebSocket client cannot connect, and you need the Socket.IO library on both sides.

**Delivery is "at most once".** If the connection breaks at the wrong moment, an event is gone. Socket.IO has a *connection state recovery*, which helps with short breaks, but it does not work with the classic Redis adapter, and is no guarantee. Reliability comes from the design in [part 2](theory-chat.md).

**The five ways to send**

```ts
socket.emit('x');                    // this connection
socket.to('room').emit('x');         // the room, except this connection
io.to('room').emit('x');             // everyone in the room, on all servers
socket.volatile.emit('x');           // drop it if the client is not ready
await socket.timeout(5000).emitWithAck('x'); // wait for an answer, but not forever
```

**Types.** The interfaces in [events.ts](code/src/chat/events.ts) are shared by server and client, so a wrong event name does not compile. Types do not check what strangers send, so each event also has a Zod schema.

**A trap for frontend developers.** After a network problem the client reconnects by itself. After a disconnect *by the server*, it does not: you must call `socket.connect()`. The same applies if the login was refused at the start. See [chat-client.ts](code/src/client/chat-client.ts).

**`ws` or Socket.IO?** Socket.IO for products with rooms and browser clients. `ws` if you need a standard protocol, clients in other languages, or minimal overhead.

**Interview check.** What does Socket.IO add to WebSockets, and what does it *not* guarantee?

---

## Lesson 7: Authentication and authorization

**Login happens once, at the handshake:**

```ts
io.use((socket, next) => {
  tokens.verify(socket.handshake.auth.token).then(
    (identity) => { socket.data = identity; next(); },
    () => next(new Error('UNAUTHENTICATED')),
  );
});
```

Socket.IO can send the token in `auth`. With plain WebSockets the browser cannot set headers. Options: a cookie with an `Origin` check, a first message with the token, or a one-time ticket that you fetch by HTTP. Avoid long-lived tokens in the URL.

**A connection outlives its permission.** An HTTP request lives for milliseconds, a socket for hours. So ask three questions:

| Event | Our answer |
| --- | --- |
| The access token expires | Disconnect. The client fetches a new token and reconnects |
| The user logs out everywhere or is banned | `disconnectUser`, on all servers |
| The user is removed from a conversation | `removeMember`: database first, then the sockets leave the room |

**Check permission for each action.** Being connected does not mean being a member. `addMessage` has the check *inside* the write: `{ _id: conversationId, members: senderId }`. No time passes between checking and writing.

**The user ID comes from the token**, never from the message. `{ senderId: 'asha' }` in the data would let anyone write as Asha. Our strict schema even refuses unknown fields.

**Limit the rate** per connection. The limiter runs in memory, because one connection belongs to one server.

**Try it.** Delete the line with `socketsLeave` in [chat-server.ts](code/src/chat/chat-server.ts). Which test fails, and what would it mean for a customer?

**Interview check.** A user was banned, but still receives messages. Why?

[Next: part 2, the chat](theory-chat.md)
