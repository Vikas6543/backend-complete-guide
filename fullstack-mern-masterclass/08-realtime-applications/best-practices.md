# Module 8: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Polling or SSE when they are enough | WebSockets for everything | Each connection is state that you must operate |
| Store, then announce | Announce, then store | Messages would vanish |
| Number per conversation | Order by time | Clocks differ |
| ID from the client for each message | Hoping that nobody retries | Duplicates |
| Listen first, then read the history | Read, then listen | Events in between are lost |
| Sync after *every* reconnect | Only when a gap is visible | The missing one may be the last |
| Identity from the token | `senderId` in the message | Anyone could be anyone |
| Rooms derived from the database | `socket.on('join', …)` | Listening to strangers |
| End connections when permission ends | Check only at the start | Banned users keep listening |
| End time for online status | Set on connect, delete on disconnect | Crashes |
| Random reconnect delay | All at once | Reconnect storm |
| Decide per event what a loss means | Treat all the same | Typing is not a payment |

## Common mistakes

- Trusting CORS for WebSockets.
- A handler without error handling: one bad message stops the server.
- One connection per React component.
- Listeners that are never removed.
- No heartbeat, or one that is slower than the load balancer's idle timeout.
- Sending large data through the socket. Send an ID, and load it by HTTP.
- Tests that only use one server.
- Tests that wait 100 ms and so hide a race.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Authentication, membership checks, validation, heartbeat, size and rate limits, sync after reconnect |
| Useful | Sequence numbers, client IDs, adapter, presence with end times, graceful deployment |
| Depends | Streams adapter, managed service, own binary format |
| Rarely needed | Long polling as a fallback, own protocol |

## Review checklist

- [ ] What if this event is lost, doubled, late or out of order?
- [ ] Who may receive it? What happens when that changes?
- [ ] Does it work if sender and receiver are on different servers?
- [ ] How many sends does one event cause in the largest room?
- [ ] What happens to a slow receiver?
- [ ] Is every timer, listener and subscription removed?
- [ ] What does the user see while disconnected?

[Next: production guide](production-guide.md)
