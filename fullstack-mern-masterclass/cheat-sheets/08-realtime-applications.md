# Cheat sheet: Module 8

**The database is the truth. A socket announces news. After every gap, ask the database.**

| Need | Use |
| --- | --- |
| News within 10 seconds or more | Polling |
| Server → client only | Server-Sent Events |
| Both directions, often | WebSocket, Socket.IO |

**Message:** client creates `clientId` → server: transaction (number + insert) → announce → ack.

| Client sees | Does |
| --- | --- |
| `seq` = last + 1 | Show |
| `seq` ≤ last | Ignore |
| `seq` > last + 1 | Sync |
| Reconnected | Always sync |
| No ack | Send again, same `clientId` |

**Race:** listen first, then read.

| Event | Store | If lost |
| --- | --- | --- |
| Message | Database | Repair |
| Read up to | Latest number | Next one repairs it |
| Online | Redis with end time | Expires |
| Typing | No | Nothing |

**Security:** `Origin` (CORS does not help) · token in the handshake · ID from the token · check membership in each write · schema, size, rate · disconnect at expiry, ban, removal.

**Socket.IO:** `socket.to(room)` without the sender · `io.to(room)` everyone · `volatile` may be dropped · `timeout().emitWithAck()` · no automatic reconnect after `io server disconnect`.

**Several servers:** Redis adapter · WebSocket only, or sticky sessions · heartbeat shorter than the idle timeout · close in groups · random reconnect delay.

**SSE:** `text/event-stream` · `no-transform` · `X-Accel-Buffering: no` · `id:` and `Last-Event-ID` · heartbeat `:` · HTTP/2.
