# Module 8: interview questions

"Design a chat" is one of the most common system design tasks. Most candidates draw WebSockets and Redis within two minutes. The rest of the hour is about what happens when a connection breaks.

## Beginner

<details><summary>1. What is the difference between HTTP and WebSocket?</summary>

HTTP: the client asks, the server answers, and each request is independent. WebSocket: one lasting connection on which both sides send at any time. It begins as an HTTP request with <code>Upgrade</code> and continues with small frames.
</details>

<details><summary>2. What are Server-Sent Events?</summary>

A normal HTTP answer that stays open, on which the server sends text events. One direction only. The browser reconnects by itself and sends the last event ID. Good for notifications, progress and AI answers.
</details>

<details><summary>3. What does Socket.IO add to WebSockets?</summary>

Named events, acknowledgements, rooms, automatic reconnecting, heartbeat, and adapters for several servers. It has its own protocol, so both sides need the library. It does not guarantee delivery.
</details>

<details><summary>4. What is a room?</summary>

A named list of connections on the server, used for sending to many. It is held in memory and is not a permission: membership is decided by the database.
</details>

<details><summary>5. When is polling enough?</summary>

When a delay of several seconds is fine, or when the page is open for a short time. It is stateless, simple and works through every proxy.
</details>

## Intermediate

<details><summary>6. How do you authenticate a WebSocket?</summary>

In the handshake: a token through Socket.IO's <code>auth</code>, a cookie together with an <code>Origin</code> check, or a short one-time ticket. Then handle the end of permission: disconnect when the token expires, and close a user's sockets after a ban or logout.
</details>

<details><summary>7. What is cross-site WebSocket hijacking?</summary>

CORS does not protect WebSockets. A foreign page opens a connection to your server, the browser adds the visitor's cookies, and the page reads the data. Check <code>Origin</code>, or do not rely on cookies for the login.
</details>

<details><summary>8. Why do you need heartbeats?</summary>

A lost network does not send a goodbye, and TCP may take many minutes to notice. Heartbeats find dead connections on both sides, and keep proxies from closing quiet ones.
</details>

<details><summary>9. How does the Redis adapter work?</summary>

Each server subscribes to Redis channels. A broadcast is sent to local connections and published. Other servers pass it to their own connections in that room. It is Pub/Sub, so events are lost while a server is not connected to Redis.
</details>

<details><summary>10. When do you need sticky sessions?</summary>

With Socket.IO's HTTP long polling, because several requests belong to one session that lives on one server. With WebSocket as the only transport, one connection stays on one server anyway.
</details>

<details><summary>11. How do you implement a typing indicator?</summary>

Send at most one event every few seconds, do not store it, drop it if the receiver is not ready, and let the receiver hide it after a few seconds without news.
</details>

## Advanced

<details><summary>12. How do you guarantee the order of messages?</summary>

Per conversation, not globally. The server gives increasing numbers in the same transaction that stores the message, so that a higher number is never visible before a lower one. Clients sort by number. Times are only for display. For very busy conversations, one owner per conversation, such as a partition of a log, gives out the numbers.
</details>

<details><summary>13. How do you make sure that no message is lost or doubled?</summary>

The client creates an ID and repeats until it is confirmed; a unique index removes repeats. The server stores before announcing. Receivers compare sequence numbers, and ask for what is missing when they see a gap and after every reconnect. So attempts are at least once, and the visible result is exactly once.
</details>

<details><summary>14. Why is a check for gaps not enough?</summary>

If the <em>last</em> message was lost, no later one shows the gap. So the client must also ask after each reconnect. For quiet conversations, a rare regular check, or sending the latest number with the heartbeat, closes the remaining hole.
</details>

<details><summary>15. Read the history first, or subscribe first?</summary>

Subscribe first. Otherwise an event between the two is in neither. Subscribing first may give an event twice, which the ID removes. The same is true for joining a room before answering a sync request.
</details>

<details><summary>16. How do you handle slow clients?</summary>

Watch the amount of unsent data. For replaceable data, such as prices, skip or keep only the latest. For messages, close the connection above a limit; the client returns and synchronises. Never let the queue grow without a limit.
</details>

## Scenario

<details><summary>17. Users are shown as online although they left hours ago.</summary>

The status is probably removed only in the disconnect handler, which does not run when a server crashes. Store a time until which each connection counts, renew it regularly, and treat expired ones as offline. Clean the existing entries once.
</details>

<details><summary>18. The product manager wants "live" numbers of visitors on each product page.</summary>

I ask what decision the visitor makes with it, and how exact it must be. Probably an approximate number every 10 to 30 seconds is enough: a sorted set or HyperLogLog in Redis, included in a cached answer. That needs no socket for each visitor.
</details>

<details><summary>19. A group with 200,000 members. What changes?</summary>

One message would cause 200,000 sends. Connect people to a room only while they have the channel open. Others get an unread hint when they open the app. No presence announcements, no typing, and read state only as a number per person. Members in their own collection. For announcements, consider reading on demand instead of sending to each person.
</details>

## Debugging

<details><summary>20. It works locally. In production, about half of the messages do not arrive.</summary>

Two servers without a working adapter: only people on the same server see each other. Check that the adapter is configured on all servers, with the same Redis, the same key prefix, and a separate connection for subscribing.
</details>

<details><summary>21. Connections break after exactly 60 seconds.</summary>

An exact time points to an idle timeout in a proxy or load balancer. Compare it with the heartbeat interval. Send heartbeats more often, or raise the timeout.
</details>

<details><summary>22. Messages appear twice in the interface.</summary>

Check whether they are stored twice. If yes: a retry without a client ID. If no: a listener was registered twice, usually an effect in React without cleanup, or the message is added both from the acknowledgement and from the event. Use the message ID as a key and ignore known ones.
</details>

## Coding

| Task | Look for |
| --- | --- |
| Rooms with plain `ws` | `Map` of `Set`s, cleanup when closing |
| Reconnect with backoff | Growing, limited, random; reset after success |
| Client that sorts and fills gaps | One sync at a time, duplicates ignored ([chat-client.ts](code/src/client/chat-client.ts)) |
| SSE endpoint in Express | Headers, heartbeat, `Last-Event-ID`, cleanup ([sse.ts](code/src/sse/sse.ts)) |
| Presence for several devices | End times, one announcement ([presence.ts](code/src/chat/presence.ts)) |

## Architecture

<details><summary>23. Design WhatsApp for one million simultaneous users.</summary>

Clarify: one-to-one and groups up to 1,000, history, offline delivery. Around 50 to 100 connection servers that hold only sockets, and a directory in Redis that says which server a user is connected to. Send events directly to those servers instead of broadcasting to all. Messages in a store partitioned by conversation, numbers per conversation, client IDs against duplicates. Offline members get push messages from a queue. Media goes directly to object storage. Presence only for contacts on the screen. Then failure: a server dies, clients reconnect with random delays and synchronise. End-to-end encryption means that the server cannot search or show previews.
</details>

<details><summary>24. How do you deploy a service with 100,000 open connections?</summary>

Compatible events, since old clients remain. Start the new servers, take old ones out of the load balancer, close their connections in groups over minutes, and let clients reconnect with random delays. Watch connects per second and the token endpoint. Test this case under load beforehand.
</details>

<details><summary>25. Build it yourself, or use a managed service?</summary>

It depends on whether real time is the product or a feature. For a feature and a small team, a managed service saves connection handling, scaling and on-call work. Reasons against it: price at many messages, data location, special logic. In both cases the truth stays in my own database, with my own numbers and sync, so changing the provider remains possible.
</details>

[Back to the module](README.md) · [Next: Module 9](../09-advanced-backend/README.md)
