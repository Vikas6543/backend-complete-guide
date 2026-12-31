# Module 3: production guide

## Where the API sits

```mermaid
flowchart LR
  U["Users"] --> C["CDN<br/>TLS, cache, compression, firewall"] --> L["Load balancer"] --> A1["API 1"] & A2["API 2"]
  A1 & A2 --> D["MongoDB"]
  A1 & A2 --> R["Redis<br/>shared limits, cache"]
```

Work belongs at the outermost layer that can do it. TLS, large attacks and static files should not reach Node.js.

## What must change before real traffic

| In this module | In production | Module |
| --- | --- | --- |
| In-memory repository | MongoDB | 4 |
| One shared API key | Users, roles, tokens | 5 |
| In-process rate limits | Redis store | 7 |
| Images on local disk | Object storage and CDN | 9, 14 |
| Logs only | Metrics, traces, alerts | 16 |

## Settings to decide deliberately

| Setting | Guidance |
| --- | --- |
| `NODE_ENV=production` | Set it. Libraries, and the docs route here, depend on it |
| `TRUST_PROXY_HOPS` | The exact count: 2 for CDN plus load balancer |
| Body limit | As small as your largest legitimate request |
| `server.requestTimeout`, `headersTimeout` | Keep limits against deliberately slow clients |
| `server.keepAliveTimeout` | Slightly above the load balancer's idle timeout |

To check the proxy setting after deploying, compare `req.ip` in a temporary log with your real address, then send a false `X-Forwarded-For` and confirm it is ignored.

## Releasing an API change

1. Is it additive? If so, ship it.
2. If not, add the new form next to the old one.
3. Mark the old one as deprecated and measure its use.
4. Move your own clients first. Remember browser tabs left open and old mobile apps.
5. Remove it when usage is near zero and the announced date has passed.

## Incident example: the disappearing customers

**Symptom.** After moving behind a CDN, 30% of users get 429 at peak times.

**Evidence.** Traffic is normal. In the logs, `req.ip` holds only a dozen addresses, all belonging to the CDN.

**Cause.** `trust proxy` was still 1. There were now two proxies, so the limiter saw the CDN's address, shared by thousands of people.

**Mitigation.** Raise the limit at once. **Fix.** Set the hops to 2, and make sure the load balancer accepts traffic *only* from the CDN; otherwise anyone reaching it directly could forge the header.

**Prevention.** A smoke test after each deploy that checks the detected client address.

## Readiness checklist

- [ ] Errors reveal nothing internal, tested with a forced failure
- [ ] Every list has a maximum page size
- [ ] Body, upload and time limits are set
- [ ] Proxy hops verified in the real environment
- [ ] CORS lists exact production origins
- [ ] Personal responses are `private` or `no-store`
- [ ] Request ID appears in responses and logs
- [ ] p95 latency and 5xx rate are on a dashboard with alerts
- [ ] A deploy during load causes no failed requests

[Next: interview questions](interview-questions.md)
