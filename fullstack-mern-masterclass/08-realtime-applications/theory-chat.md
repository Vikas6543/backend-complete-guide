# Module 8 theory, part 2: a chat on several servers

Lessons 8 to 14. [Part 1](theory.md) covers WebSockets, Server-Sent Events and Socket.IO.

---

## Lesson 8: Chat architecture

```mermaid
flowchart LR
  A[Asha] <-->|socket| S1[Server 1]
  B[Ravi] <-->|socket| S2[Server 2]
  S1 & S2 --> M[(MongoDB<br/>messages: the truth)]
  S1 <--> R{{Redis<br/>Pub/Sub, presence}}
  S2 <--> R
  S1 -->|member is offline| Q[[Push job]]
```

**The way of a message**

```mermaid
sequenceDiagram
  participant A as Asha
  participant S as Server 1
  participant M as MongoDB
  participant R as Redis
  participant B as Ravi, server 2
  A->>A: show "sending", create clientId
  A->>S: message:send (clientId, text)
  S->>M: transaction: next number, insert
  S->>R: publish to the room
  R-->>B: message 42
  S-->>A: ack: message 42
  A->>A: show "sent"
```

**First store, then announce.** If the announcement is lost, the message still exists. The other way round, people could see a message that is gone after a reload.

**The data** ([chat-store.ts](code/src/chat/chat-store.ts))

| Collection | Fields | Index |
| --- | --- | --- |
| `conversations` | `members`, `lastSeq`, `read` per member | `members` |
| `messages` | `conversationId`, `seq`, `senderId`, `clientId`, `text`, `sentAt` | unique `(conversationId, seq)`, unique `(conversationId, senderId, clientId)` |

Messages have their own collection, because a conversation grows without limit (Module 4). `members` inside the conversation suits groups up to a few hundred people. For larger ones, use a separate `memberships` collection.

**Unread messages** cost nothing: `lastSeq - read[user]`. There is no counter that must be increased for each member and message.

**Interview check.** Why store before sending? What does the user see if storing is slow?

---

## Lesson 9: Order, duplicates and gaps

This is the heart of a chat, and the favourite topic of interviewers.

**Problem 1: order.** Clocks of phones and servers differ, so time cannot decide. Each conversation has a counter, and every message gets the next number, `seq`.

**Why a transaction?** Without one:

1. Server 1 takes number 6.
2. Server 2 takes number 7 and stores its message.
3. Ravi asks "everything after 5?" and gets 7.
4. Server 1 stores message 6.
5. Ravi asks "everything after 7?". He never sees 6.

In a transaction, two senders conflict on the conversation, so number 7 is never visible before 6. The price: messages of *one* conversation are written one after another. That is plenty for people. A live stream with thousands of messages per second needs another design.

**Problem 2: duplicates.** Asha sends, the server stores, and the answer is lost in a tunnel. Her app sends again. Without protection, the message appears twice.

The *client* creates an ID, `clientId`, before the first attempt, and uses it again for each retry. A unique index allows it once. For a repeat the server returns the existing message. This is an *idempotency key*, the same idea as for payments in Module 9.

**Problem 3: gaps.** Redis or the network lost an announcement. The client has 5 and receives 7. The numbers show the gap, so the client asks for "everything after 5".

**All three together** make *at-least-once* attempts look like *exactly once* on the screen:

| Situation | Client's reaction |
| --- | --- |
| `seq` = last + 1 | Show it |
| `seq` ≤ last | Ignore: already known |
| `seq` > last + 1 | Ask for the missing ones |
| Connected again | Always ask: the last messages may be missing, and then there is no gap to see |
| No answer to a send | Send again with the same `clientId` |

[chat-client.ts](code/src/client/chat-client.ts) implements this table in about 100 lines without a framework, so you can use it from React.

**Try it.** Delete the line for the gap in `#receive`, and run `test/client.test.ts`. Two tests fail.

**Interview check.** Two people press "send" in the same millisecond on different servers. Who comes first, and do all see the same order?

---

## Lesson 10: Rooms

**In simple terms.** A room is a list of connections with a name. `io.to('conversation:42').emit(…)` reaches all of them.

Rooms exist only on the server and only in memory. A room is **not** a permission and **not** a member list. The database holds the members; rooms are derived from it at each connect.

We use two kinds:

- `user:asha`: all devices of one person. Used for "disconnect this user" and "you were added to a group".
- `conversation:42`: all connected members.

**Two races when joining**, both found while building this module:

1. **Removed while connecting.** The server reads "Ravi is a member", then someone removes him, then he joins the room and keeps listening. So we read the list again after joining, and leave what is no longer there.
2. **Synchronised too early.** The client connects and asks for its history. The server answers *before* it has joined the rooms. A message sent between the two is missed. So `message:sync` first waits for joining to finish. The test makes joining slow on purpose.

The second one is the same race as in [Lesson 5](theory.md#lesson-5-real-time-notifications): **first listen, then read.**

**Changing membership from any server.** `io.in(room).socketsJoin()`, `socketsLeave()` and `disconnectSockets()` work on all servers through the adapter. You may be handling an HTTP request on server 1, while Ravi is connected to server 2.

**Common mistake.** `socket.on('join', (room) => socket.join(room))`. This lets everybody listen to every conversation.

**Interview check.** How do you prevent a user from joining a room that is not theirs?

---

## Lesson 11: Online status

It looks like the easiest feature, and is one of the hardest.

| Simple idea | Problem |
| --- | --- |
| `online: true` on connect, `false` on disconnect | Closing one of two tabs shows the person as offline |
| Counter: +1 and −1 | The server crashes, the −1 never comes, and the person is online forever |
| Announce every change | Reloading a page: "offline", "online", for everyone |

[presence.ts](code/src/chat/presence.ts) keeps, for each connection, *the time until which it counts*:

```text
user:asha      connection-1 → 12:01:00     connection-2 → 12:00:45
online         asha → 12:01:00             ravi → 12:00:50
```

- **Alive:** each server renews its connections every 20 seconds, for the next 60.
- **Disconnected:** the time is set to "now + 5 seconds" instead of deleting it. If the person comes back within that time, nobody notices.
- **Crash:** nobody renews, so the entry ends by itself.
- **Announcing:** each server looks for expired users every second. A script removes and returns them in one step, so only one server announces it.

**One path for all cases** is the reason why this is reliable. A disconnect, a crash and a lost network differ only in the time that is left.

**The cost.** If 1,000 people share a group, one login causes 1,000 messages. In large groups, do not announce. Let the client ask for the people currently on its screen.

**Privacy.** Online status tells when somebody sleeps. Show it only to people who share a conversation, and let users switch it off.

**Interview check.** How do you show "last seen", and what happens when a server loses power?

---

## Lesson 12: Typing indicators and read receipts

**Typing** is the opposite of a message: worthless after two seconds.

- Do not store it. Send it with `volatile`, so it is dropped rather than delayed.
- The client sends at most one event every two to three seconds while typing, not one per key.
- The *receiver* removes the indicator after about four seconds without news. Never rely on a "stopped typing" event, because it can be lost.
- Check with `socket.rooms.has(room)`. It is enough here and costs no database query.

**Read receipts** are state, so they are stored. "Read up to 42" is one number per member, not a flag per message. `$max` makes sure that it never goes backwards when an old event arrives late.

| Kind of information | Store? | Lost event |
| --- | --- | --- |
| Message | Yes, before sending | Must be repaired |
| Read up to | Yes, only the latest | The next one repairs it |
| Online | Redis, with an end time | Expires |
| Typing | No | Irrelevant |

Deciding this *per event* is the core of a good real-time design.

**Interview check.** Design read receipts for a group with 500 members.

---

## Lesson 13: Scaling WebSockets

**The problem.** Asha is connected to server 1 and Ravi to server 2. Server 1 does not know Ravi's connection.

**The solution** is an *adapter*. `io.to(room).emit()` also publishes the event in Redis, and every server passes it to its own connections.

```mermaid
flowchart LR
  LB[Load balancer] --> S1[Server 1] & S2[Server 2] & S3[Server 3]
  S1 & S2 & S3 <--> R{{Redis Pub/Sub}}
```

| Adapter | Remark |
| --- | --- |
| Redis (`@socket.io/redis-adapter`) | The common choice. Events are lost while Redis is unreachable |
| Redis Streams | Continues after a short interruption, supports connection state recovery |
| Sharded Redis | For Redis Cluster |
| MongoDB, Postgres | If you have no Redis and little traffic |

Because of Lesson 9, a lost event is no catastrophe here: clients notice the gap.

**Sticky sessions.** Socket.IO normally starts with HTTP long polling, and several requests belong to one session. They must all reach the same server, so the load balancer needs *sticky sessions*. We only allow `transports: ['websocket']`. Then there is one connection and no such need. The price: networks that block WebSockets are excluded, which is rare today.

**How many connections per server?** Idle connections cost mostly memory, some tens of kilobytes each. Ten thousand per process is realistic; measure with your own code. The limit is usually not the number of connections, but the *messages multiplied by receivers*: one message to a room of 5,000 is 5,000 sends.

**System limits:** open files per process (`ulimit -n`), the idle timeout of the load balancer (60 seconds on an AWS Application Load Balancer; heartbeats must be more frequent), and memory.

**Uneven load.** Connections stay. A new server receives only new ones, and the old servers stay full. Scale on the number of connections, not only on CPU.

**Deployment** disconnects everybody at once:

1. Stop accepting, then close connections *in groups* rather than all in one second.
2. Clients wait a random time before reconnecting. Without this, 50,000 clients come back in the same second: a *reconnect storm*. Each one also needs a token check, its rooms and a sync.
3. Wait for running work. Here `chat.close()` waits for it, and the Redis connections are closed with `quit()`, which lets the last commands finish. The first version used `disconnect()`, and the tests reported failed commands during shutdown.

**Managed alternatives:** AWS API Gateway WebSockets, AWS AppSync, Ably, Pusher. They take over the connections, and you pay per message. Often sensible for small teams, and necessary with serverless hosting such as Vercel, where long connections fit badly.

**Interview check.** Your chat runs on one server. What exactly breaks when you start a second?

---

## Lesson 14: Using it in React

```tsx
// Outside of the component: one connection for the app, not one per component.
const ChatContext = createContext<ChatClient | null>(null);

function useMessages(client: ChatClient, store: ChatStoreAdapter, conversationId: string) {
  useEffect(() => { client.open(conversationId); }, [client, conversationId]);
  return useSyncExternalStore(store.subscribe, () => store.messages(conversationId));
}
```

This sketch is not covered by the tests. `useSyncExternalStore` needs a *new* array whenever something changed, and the *same* one otherwise. `ChatClient` calls `onChange` for each change, so a small adapter can copy the list there and inform its subscribers. That adapter is [Exercise 6](exercises.md#exercise-6-the-react-client-3-h).

**Rules**

- One connection per tab. In development, React's Strict Mode runs effects twice, which creates two connections if you connect inside a component.
- Always remove listeners in the cleanup function: `socket.off('message', handler)`.
- Load the first page by HTTP, or in a server component, and use the socket for news.
- With TanStack Query: on a socket event, update the cache with `setQueryData`, or simply call `invalidateQueries`. The second is less efficient, but hard to get wrong.
- Show the connection state. "Reconnecting…" is better than messages that silently do not leave.

**Interview check.** Messages appear twice in development, but not in production. Why?

[Next: practical examples](practical-examples.md)
