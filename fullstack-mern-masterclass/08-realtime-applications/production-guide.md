# Module 8: production guide

## Setup

```mermaid
flowchart LR
  C[Clients] -->|wss| LB[Load balancer]
  LB --> R1[chat server 1] & R2[chat server 2]
  LB --> API[HTTP API × 3]
  R1 & R2 <--> RE{{Redis}}
  R1 & R2 & API --> M[(MongoDB)]
  API -->|new member, ban| RE
```

Run chat servers separately from the HTTP API. They are scaled by connections, not by CPU, and you deploy them less often.

If the API must send events without having sockets itself, use [`@socket.io/redis-emitter`](https://socket.io/docs/v4/redis-adapter/#emitter).

## Proxy

NGINX must be told to pass on the upgrade:

```nginx
map $http_upgrade $connection_upgrade { default upgrade; '' close; }

location /socket.io/ {
  proxy_pass http://chat;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection $connection_upgrade;
  proxy_read_timeout 75s;      # longer than the heartbeat (25 s by default in Socket.IO)
}
location /notifications/stream {
  proxy_pass http://api;
  proxy_buffering off;
  proxy_read_timeout 75s;
}
```

This configuration was not run in this module; Module 12 starts NGINX in Docker. An AWS Application Load Balancer supports WebSockets without special settings, with an idle timeout of 60 seconds.

Always use `wss://`. Some old proxies break unencrypted WebSockets.

## What to watch

| Signal | Means |
| --- | --- |
| Open connections per server | Capacity, uneven load |
| Connects per second | Peaks show reconnect storms |
| Disconnects by reason | `ping timeout`: network. `transport close`: tabs or proxies. `io server disconnect`: us |
| Time from storing to delivery | What users feel |
| How often clients report a gap | Lost announcements |
| Event-loop delay, memory | Rooms that are too large, slow clients |
| Refused logins | Expired tokens, a broken refresh, or an attack |

## Deploying

1. Let the new servers become ready first.
2. Mark an old server as "not ready", so that it receives no new connections.
3. Close its connections in groups, over 30 to 60 seconds.
4. Clients reconnect after a random delay and synchronise.
5. Stop the process when no connection is left, or after a limit.

Old clients live for days in open tabs. Change events only in compatible ways: add fields, do not rename. For large changes, send the client's version in the handshake, and ask very old ones to reload.

## Incident example: every deployment is an outage

**Report.** For five minutes after each deployment, logging in to the shop is slow or fails. The chat team says: "our servers restart in ten seconds".

**Evidence.** At the moment of the restart, 40,000 sockets close at once. Two seconds later the API that renews tokens receives 38,000 requests. The database is at its limit, answers are slow, the clients' attempts run into timeouts, and all try again together.

**Cause.** Three things at once. The chat closed all connections in one second. The clients used `reconnectionDelay: 1000` without randomness, copied from an old example. And each reconnect fetched a new token, even when the old one was valid for eight more minutes.

**Contain.** Limit requests at the token endpoint so that the shop's login has its own share.

**Prevent**

1. Close connections in groups.
2. Random delays with a growing upper limit.
3. Reuse a token that is still valid for more than a minute.
4. Load test the *reconnect*, not only the connected state.

**Lesson.** Idle connections are cheap, new ones are expensive. Plan for the moment when all of them are new.

## Readiness checklist

- [ ] `wss` only, origin list, token check, limits for size and rate
- [ ] Heartbeat shorter than every idle timeout on the way
- [ ] Tested with two servers, and with one stopped during a conversation
- [ ] Clients synchronise after each reconnect
- [ ] Bans and "log out everywhere" end connections on all servers
- [ ] Deployment closes connections in groups
- [ ] Reconnect of all clients has been load tested
- [ ] File limit (`ulimit -n`) and memory fit the expected number of connections
- [ ] Rules for storing and deleting messages are decided (privacy law, reports of abuse)

[Next: interview questions](interview-questions.md)
