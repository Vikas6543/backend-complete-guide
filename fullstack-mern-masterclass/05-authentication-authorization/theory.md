# Module 5 theory, part 1: proving who someone is

Lessons 1 to 8. [Part 2](theory-accounts.md) covers account flows and permissions.

**A rule for the whole module:** understand how it works, then use maintained libraries or a service for the difficult parts. This code uses libraries for hashing and JWTs. It writes TOTP and the Google flow by hand so that you can see inside.

---

## Lesson 1: Authentication vs authorization

**In simple terms.** *Authentication*: who are you? *Authorization*: may you do this? A passport and a boarding pass.

```mermaid
flowchart LR
  R["Request"] --> A{"Authentication<br/>valid token and session?"}
  A -->|"no"| E1["401"]
  A -->|"yes"| P{"Permission<br/>may this role do it?"}
  P -->|"no"| E2["403"]
  P -->|"yes"| O{"Ownership<br/>this particular record?"}
  O -->|"no"| E3["404 or 403"]
  O -->|"yes"| H["Handler"]
```

**The third question is the one most often forgotten.** A logged-in customer requests `/orders/OTHER_ID` and receives someone else's order. This is *broken access control*, number one in the OWASP Top 10. Frameworks cannot find it for you, because only your code knows who owns what.

**Common mistake.** Hiding a button in React and calling it authorization.

**Interview check.** Give an example where authentication succeeds and authorization fails, twice: once by role, once by ownership.

---

## Lesson 2: Password hashing

**In simple terms.** Never store a password. Store the result of a slow one-way function. When someone logs in, run it again and compare.

**Why slow?** Databases leak. The attacker then guesses offline, billions of times. From [01-password-hashing.ts](code/src/examples/01-password-hashing.ts), on one CPU core:

```text
guesses per second on one core: SHA-256 ~213,987, Argon2id ~37
```

Graphics cards widen the gap: they compute billions of SHA-256 hashes per second. Argon2id also needs much *memory* for each guess, which they cannot provide cheaply.

| Term | Meaning |
| --- | --- |
| Hash | One way; cannot be reversed |
| Encryption | Two ways with a key. Wrong for passwords |
| Salt | Random value per password, so equal passwords give different hashes. Stored in the hash, not secret |
| Pepper | Optional extra key kept outside the database |

**Argon2id or bcrypt?** Argon2id for new systems. bcrypt is still acceptable, but only uses the first 72 bytes and needs little memory. Existing bcrypt hashes need no emergency migration.

**Raising the cost later.** The settings are stored in each hash. At login you have the password for a moment, so rehash then ([`needsRehash`](code/src/auth/passwords.ts)).

**Timing.** If an unknown email answers in 2 ms and a known one in 60 ms, an attacker can list your customers. The code verifies against a dummy hash when there is no user.

**Password rules that help:** a long minimum length, a check against known leaked passwords, and permission to paste. **Rules that do not:** "one capital and one symbol", and forced changes every 90 days. Both produce `Summer2026!`. The course uses a minimum of 12 characters. Current NIST guidance asks for 15 when a password is the only factor, so check what your industry requires.

**Common mistakes**

- Fast hashes: MD5, SHA-256.
- No maximum length: hashing a 10 MB "password" is a cheap attack.
- Logging request bodies on the login route.

**Try it.** Measure the login time for memory costs of 19, 64 and 128 MB. How many logins at once can a 1 GB server manage with each?

**Interview check.** Why is a salt not secret, and what does it prevent?

---

## Lesson 3: Sessions vs JWT

**In simple terms.** A *session* is a cloakroom ticket: a meaningless number, and the server keeps the coat. A *JWT* is a signed letter: it says who you are, and anyone with the key can check the signature.

| | Server session | JWT access token |
| --- | --- | --- |
| Contents | Random ID | Readable claims |
| Checking | Look-up in a store | Signature only |
| Ending it | Delete it: immediate | Valid until it expires |
| Several services | All need the store | Each can verify alone |
| Size | Small | Hundreds of bytes per request |

**Both can be equally secure.** Popular claims to avoid: "JWT is more secure", and "sessions do not scale". A Redis look-up takes about a millisecond.

[03-server-sessions.ts](code/src/examples/03-server-sessions.ts) is a complete session login in about 40 lines. Note one detail:

```text
new id after login: true
```

**Session fixation.** If the ID stays the same after login, an attacker can plant a known ID in your browser and wait until you log in with it. Always create a new one.

**What this module does: a mix.** Short JWTs for requests, plus a session record per device in the database.

```mermaid
flowchart LR
  L["Login"] --> S["Session record<br/>one per device"]
  S --> A["Access token<br/>JWT, 10 minutes"]
  S --> R["Refresh token<br/>random, in a cookie"]
  R -->|"exchange, one time only"| A
```

**A choice you should be able to defend.** Our `authenticate` middleware checks the session in the database on *every* request.

| | Check the token only | Also check the session |
| --- | --- | --- |
| Logout and role changes work | After up to 10 minutes | At once |
| Cost | None | One or two indexed reads |

We chose immediate effect. If you always check the session, is the JWT still useful? Honestly, only a little: a plain session would do. The JWT earns its place when *other* services verify it without calling this one. Many systems check only the token on ordinary reads and check the session for sensitive actions.

**Recommendation for one web app with one backend:** cookie sessions are the simplest sound choice.

**Interview check.** "How do you log out a user with a JWT?" *(Short lifetimes, revoking the refresh token, and a server-side check where it must be immediate.)*

---

## Lesson 4: JWT in depth

**In simple terms.** Three parts joined by dots: header, claims, signature.

```text
eyJhbGciOiJIUzI1NiJ9 . eyJzdWIiOiJ1MSJ9 . qf3...
header: algorithm      payload: claims    signature
```

**It is signed, not encrypted.** Everyone can read it, as [02-jwt.ts](code/src/examples/02-jwt.ts) shows. Never put secrets or personal data in it.

| Claim | Meaning | Check it? |
| --- | --- | --- |
| `sub` | The user | Yes |
| `iss`, `aud` | Who issued it, for whom | Yes, or a token for another app is accepted |
| `exp` | Expiry | Yes |
| `sid` (ours) | Session | Yes |

**HS256 or RS256/ES256?** HS256 uses one shared key: whoever can *check* tokens can also *create* them. Fine within one service. With several services, use a private key to sign and publish the public key (a JWKS), so the others can only verify.

**Known attacks**

1. *`alg: none`*: the token says "I am not signed".
2. *Algorithm confusion*: the server's public key is misused as an HS256 secret.
3. *Weak secret*: `JWT_SECRET=secret` can be guessed offline from a single token.

The first two are defeated by naming the allowed algorithm in *your* code: `algorithms: ['HS256']`. For the third, configuration requires 32 random bytes.

**Verify, do not decode.** `decode()` checks nothing.

**Changing keys.** Give keys an ID (`kid`), and accept old and new for one token lifetime.

**Try it.** Paste a token from your running server into a decoder that works offline. What can you learn about the user?

**Interview check.** Why is `aud` important if the signature is valid?

---

## Lesson 5: Refresh tokens, rotation and reuse detection

**In simple terms.** The access token is a day pass. The refresh token is the card used to print the next one. The card is worth more, so it gets more protection.

**Why two?** A short access token limits the damage if it leaks, and the user should not have to log in every ten minutes.

| | Access token | Refresh token |
| --- | --- | --- |
| Life | 10 minutes | 7 days without use, 30 at most |
| Form | JWT | 256 random bits |
| In the browser | Memory | `HttpOnly` cookie |
| On the server | Not stored | Only its hash |
| Sent to | Every API route | `/v1/auth` only |

**Rotation.** Each refresh token works *once* and is exchanged for a new one. If a used token appears again, there are two copies: one belongs to a thief. We cannot tell which, so we end the session for both.

```mermaid
sequenceDiagram
  participant T as Thief
  participant S as Server
  participant U as User
  Note over T,U: Token R1 was stolen
  T->>S: refresh with R1
  S-->>T: R2 (R1 is now used)
  U->>S: refresh with R1
  S->>S: R1 used before: revoke the session
  S-->>U: 401, log in again
  T->>S: refresh with R2
  S-->>T: 401: the thief is out too
```

Read `refresh` in [session.service.ts](code/src/auth/session.service.ts):

1. **Claim atomically**: `findOneAndUpdate({ _id, usedAt: null }, ...)`. The Module 4 pattern: of five parallel refreshes, exactly one succeeds.
2. **Used tokens are kept** until they expire. Without them you could not recognise reuse.
3. **Two tabs problem.** Two tabs may refresh at the same moment, which looks like theft. Within 10 seconds we answer 409 "try again" and **give out no token**. The browser already has the new cookie, so the retry works, and a thief gains nothing.

The remaining cost: if the server's answer is lost on a bad network, the browser still holds the old token, and after 10 seconds the user must log in again. That is a deliberate trade.

**On the frontend.** Let one refresh run at a time (the `singleFlight` helper from Module 1), then repeat the failed request once.

**Why is SHA-256 enough here, but not for passwords?** The token has 256 bits of randomness, so it cannot be guessed. People's passwords can.

**Common mistakes**

- Refresh tokens stored in plain text.
- Rotation without reuse detection.
- Refreshing forever, with no final limit.

**Try it.** Log in with curl, refresh twice, then use the first cookie again after ten seconds.

**Interview check.** Draw the theft scenario. What if the *user* refreshes first and the thief second?

---

## Lesson 6: Secure cookies

**In simple terms.** A cookie is sent by the browser automatically. Its attributes decide when, where, and who may read it.

| Attribute | Effect | Ours |
| --- | --- | --- |
| `HttpOnly` | JavaScript cannot read it | Yes |
| `Secure` | HTTPS only | Yes |
| `SameSite` | Not sent with requests from other sites | `Strict` |
| `Path` | Only these URLs | `/v1/auth` |
| `Domain` | Leave out: only this host. If set, all subdomains get it | Left out |
| `Expires` | Without it, ends with the browser session | Set |

**Names with power.** The browser refuses a cookie named `__Secure-…` unless it is `Secure`. `__Host-…` additionally requires `Path=/` and no `Domain`, which protects against subdomains. We want a narrow path, so we use `__Secure-`.

**`SameSite` values.** `Strict`: never sent from other sites. `Lax`: also sent when the user follows a link. `None`: always sent, for real cross-site use. Google's return visit starts from another site, so the short-lived OAuth cookie is `Lax`.

**Site is not origin.** `app.shop.com` and `api.shop.com` are different *origins* but the same *site*, so `Strict` works between them. `shop.com` and `shop-api.net` are different sites, and it would not.

**Common mistakes**

- Clearing a cookie using different attributes than it was set with; nothing happens.
- Testing on plain HTTP and removing `Secure` for everybody. The code decides from `APP_URL`.

**Try it.** Look at the cookie in your browser's developer tools. Then try `document.cookie`.

**Interview check.** Which attack does each of `HttpOnly`, `Secure` and `SameSite` address?

---

## Lesson 7: CSRF

**In simple terms.** Cross-site request forgery: a hostile page makes *your* browser send a request to a site where you are logged in. Cookies go along automatically.

```mermaid
sequenceDiagram
  participant E as evil.example
  participant B as Your browser
  participant S as Shop
  B->>E: open page
  E-->>B: hidden form that posts to the shop
  B->>S: POST /transfer, cookie attached
  S-->>B: done, unless protected
```

**When does it apply?** Only when the browser attaches credentials *by itself*: cookies, basic authentication. A token in an `Authorization` header is added by your code, and other sites cannot do that. So in this design only the cookie routes need protection: login, refresh and logout.

**Layers used**

1. `SameSite=Strict`.
2. `requireTrustedOrigin` compares the `Origin` header with an allowlist. Browsers set this header, and page scripts cannot change it.

**CSRF tokens** are the classic third method: a secret value in the page that must be repeated in the request. Use them if you have form-based pages or must support `SameSite=None`.

**CORS is not CSRF protection.** A simple form post needs no permission from CORS. The harm is done even if the attacker cannot read the answer.

**Common mistakes**

- GET requests that change something. `Lax` cookies are sent on links.
- Believing that JSON APIs are immune. Some servers parse JSON whatever the `Content-Type`.

**Try it.** Write a small HTML page on another port that posts to `/v1/auth/logout`. Which layer stops it? Is another port another *site*?

**Interview check.** Does an API that uses only bearer tokens need CSRF protection?

---

## Lesson 8: XSS and token storage

**In simple terms.** Cross-site scripting: an attacker's JavaScript runs in *your* page, with all the rights of the user.

**You know the frontend part.** React escapes text. The holes are `dangerouslySetInnerHTML`, `href={userInput}` with `javascript:` URLs, and third-party scripts.

**Where should the token live?**

| Place | Script can steal it | Survives a reload |
| --- | --- | --- |
| `localStorage` | **Yes**, and use it elsewhere for its whole life | Yes |
| JavaScript memory | With more effort | No; refresh gives a new one |
| `HttpOnly` cookie | Cannot read it | Yes |

We keep the access token in memory, and the refresh token in an `HttpOnly` cookie.

**Be honest about the limit.** With XSS an attacker can still send requests *from the victim's open page*, including to `/refresh`. `HttpOnly` prevents taking the token away; it does not make XSS harmless. Preventing XSS remains the main task.

**Backend contributions**

- `Content-Security-Policy` on the pages: only your scripts run. It is most useful on your frontend host, and Module 11 covers it.
- `Content-Type: application/json` and `nosniff`, so that answers are never treated as HTML.
- Clean HTML from rich-text editors with a maintained sanitizer, never with your own regular expression.
- Never serve user uploads from the main domain.

**Try it.** In a test app, put a token in `localStorage`, then read it from the console. Repeat with an `HttpOnly` cookie.

**Interview check.** "We moved the token to an `HttpOnly` cookie, so XSS is no longer a problem." Respond.

---

## Official documentation

- OWASP cheat sheets: [authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) · [XSS](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [JWT best practices, RFC 8725](https://www.rfc-editor.org/rfc/rfc8725) · [MDN: Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) · [NIST password guidance](https://pages.nist.gov/800-63-4/sp800-63b.html)

[Continue to part 2](theory-accounts.md)
