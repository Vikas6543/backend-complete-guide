# Module 8: exercises

## Exercise 1: find the problems (40 min)

At least ten.

```ts
const io = new Server(server, { cors: { origin: '*' } });
const online = new Set<string>();

io.on('connection', (socket) => {
  const userId = socket.handshake.query.userId as string;
  online.add(userId);
  io.emit('online', [...online]);

  socket.on('join', (room) => socket.join(room));

  socket.on('message', async ({ room, senderId, text }) => {
    io.to(room).emit('message', { senderId, text, time: Date.now() });
    await Message.create({ room, senderId, text });
  });
  socket.on('typing', async ({ room }) => {
    await Typing.create({ room, userId });
    io.to(room).emit('typing', userId);
  });
  socket.on('disconnect', () => { online.delete(userId); });
});
```

<details><summary>Answers</summary>

1. The user ID comes from the query: anyone can be anyone.
2. Every website may connect.
3. `online` is in memory: wrong with two servers.
4. The first closed tab shows the user as offline.
5. The online list goes to everybody: a privacy problem, and expensive.
6. Offline is never announced.
7. Anyone can join any room.
8. `senderId` comes from the client.
9. Sent before it is stored: a message can vanish after a reload.
10. No check that the sender is a member.
11. No validation, no size limit, no rate limit.
12. `await` without `try`: one database error is an unhandled rejection, which stops the process.
13. No acknowledgement and no ID: retries create duplicates, and losses go unnoticed.
14. Order by the server's clock.
15. Typing is stored in the database, and is also sent to the person typing.

</details>

## Exercise 2: choose the transport (20 min)

1. Progress of a video conversion
2. A multiplayer drawing board
3. "Is my order shipped?", on a page that is open for a minute
4. Answers of an AI assistant, word by word
5. Live position of a delivery driver on the customer's map
6. The driver's app sending its position

<details><summary>Possible answers</summary>1. SSE or polling. 2. WebSocket. 3. Polling, or nothing. 4. SSE. 5. SSE. 6. Plain HTTP requests every few seconds; they survive bad networks well, and can be collected while offline.</details>

## Exercise 3: predict (20 min)

1. Redis stops for ten seconds. What works, and what does not?
2. Server 1 loses power. What do its users see, and after how long are they shown as offline?
3. Ravi is removed from a group while he is typing a message.
4. A client sends `message:sync` with `after: 0` in a conversation with 50,000 messages.

<details><summary>Answers</summary>

1. Messages are stored and confirmed, because MongoDB works. How soon others see them depends on the connection to Redis: the client waits and repeats commands, but Pub/Sub does not deliver what was sent while a server was not listening. The gap is filled with the next message or reconnect. Presence and offline notifications suffer.
2. Clients notice it through the missing heartbeat (up to 45 seconds with default settings, and sooner if the connection is reset) and reconnect to server 2. Whoever does not come back is shown as offline after at most 60 seconds.
3. He no longer receives anything. His message gets `NOT_FOUND`, and the client marks it as failed.
4. It loads 500 pages. See Exercise 4.

</details>

## Exercise 4: load history backwards (60 min)

A real chat shows the *latest* 50 messages and loads older ones while scrolling. Add `message:history` with `before`. Then change the client: it starts with the latest page. What does "gap" mean now, and which number does it start from?

## Exercise 5: edit and delete (90 min)

Messages can be changed or deleted by their sender within 15 minutes. The difficulty: a client that was offline asks for "everything after 42", but the change concerns message 17.

<details><summary>Hint</summary>

Give the *conversation* a counter of changes, and store on each message the number of its latest change. Sync then asks "everything that changed after change 90". New messages, edits and deletions are all changes. For a deletion, keep an entry without the text.

</details>

## Exercise 6: the React client (3 h)

Run `npm run dev` and build a small interface with Vite on port 5173: conversation, "sending" and "failed" states, typing, online status, connection state. Write the adapter for `useSyncExternalStore` from [Lesson 14](theory-chat.md#lesson-14-using-it-in-react).

Test it with the network switched off in the developer tools. Write three messages, switch it on again, and check the order.

## Exercise 7: last seen (45 min)

Show "last seen at 14:32". When do you write it: at each heartbeat, or once when the person goes offline? Which one also works after a crash? Respect a privacy setting that works in both directions: whoever hides it cannot see that of others.

## Exercise 8: measure (60 min)

Write a script that opens 1,000 connections from one process and sends one message to a room with all of them. Measure memory per connection and the time until the last one has received it. Then use two servers. Keep the script below one minute.

---

## Major project

Build [Project 3: Real-Time Chat](../projects/realtime-chat/README.md) from an empty folder. Start with the store and its tests, then the server, then the client. Do not begin with the interface.

[Next: best practices](best-practices.md)
