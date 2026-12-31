# Module 5: interview questions

Almost every full stack interview asks about authentication. Weak answers list tools. Strong answers name the attack that each measure stops.

## Beginner

<details><summary>1. Authentication or authorization?</summary>

Authentication establishes identity; failure is 401. Authorization decides what that identity may do; failure is 403. Ownership of a specific record is part of authorization, and is the part most often forgotten.
</details>

<details><summary>2. Why hash passwords instead of encrypting them?</summary>

Encryption can be reversed by whoever has the key. The server never needs the original password, only a comparison. Use a slow, salted, memory-hard hash such as Argon2id.
</details>

<details><summary>3. What is inside a JWT? Is it secret?</summary>

A header, claims and a signature. It is only encoded, so anyone can read it. The signature prevents changes. Do not put private data in it.
</details>

<details><summary>4. What does <code>HttpOnly</code> do?</summary>

It stops JavaScript from reading the cookie, so XSS cannot copy it out. Scripts in the page can still cause requests that send it.
</details>

<details><summary>5. What is a salt?</summary>

Random data unique to each password, stored with the hash. It makes equal passwords hash differently and defeats precomputed tables. It does not make one weak password strong.
</details>

## Intermediate

<details><summary>6. Sessions or JWT?</summary>

Sessions: simple, immediate revocation, one look-up per request. JWT: verified without a look-up, good across services, hard to revoke early. For one web app I would choose sessions. For several services, short JWTs with a revocable refresh token.
</details>

<details><summary>7. Where do you store tokens in a React app?</summary>

Refresh token in an <code>HttpOnly</code>, <code>Secure</code>, <code>SameSite</code> cookie with a narrow path. Access token in memory. <code>localStorage</code> lets any injected script take a token away and use it elsewhere. Neither choice replaces preventing XSS.
</details>

<details><summary>8. Explain CSRF and your defence.</summary>

Another site causes the browser to send a request with cookies attached. Defences: <code>SameSite</code>, checking <code>Origin</code>, and CSRF tokens for form-based apps. Bearer tokens in headers are not sent automatically, so those routes are not affected.
</details>

<details><summary>9. How do you log out a JWT user immediately?</summary>

A signature check alone cannot. Revoke the session and refresh token, keep access tokens short, and check a session or version number on the server where an immediate effect is needed.
</details>

<details><summary>10. How do you implement password reset?</summary>

Same response for every email; a long random token, stored hashed, short-lived, single-use; link built from configuration; end all sessions; notify the user; do not disable two-factor.
</details>

<details><summary>11. RBAC or permissions?</summary>

Roles group permissions. Code should check permissions, so a policy change is a data or table change. Add ownership or attribute checks where the record matters.
</details>

## Advanced

<details><summary>12. Explain refresh-token rotation and reuse detection.</summary>

Each refresh token is exchanged once. Used tokens are remembered. If one returns, two parties hold it, so the whole session is revoked. The claim must be atomic. Handle simultaneous refreshes from two tabs with a short window in which no token is given out.
</details>

<details><summary>13. Which JWT attacks do you know?</summary>

<code>alg: none</code>, HS/RS confusion, weak secrets, missing <code>aud</code> or <code>iss</code> checks, and using one kind of token as another. Fix the algorithm in code, use strong keys, and check all claims including type.
</details>

<details><summary>14. Why does Google login need <code>state</code>, <code>nonce</code> and PKCE?</summary>

<code>state</code> binds the callback to the browser that started, stopping login CSRF. <code>nonce</code> binds the ID token to this attempt, stopping replay. PKCE binds the code to its requester, so an intercepted code is useless.
</details>

<details><summary>15. When is it safe to link a social login to an existing account by email?</summary>

When both sides have proven control of the address, and the provider is authoritative for it, such as Google for Gmail or a Workspace domain. Otherwise require login to the existing account first. Afterwards identify by the provider's subject ID.
</details>

<details><summary>16. How do you design authorization for B2B customers with custom roles?</summary>

Permissions are fixed in code; roles are data per tenant that map to them. Every query is limited to the tenant. Membership joins user, tenant and role, since one user can belong to several. Cache with invalidation, record changes, and prevent people granting permissions they do not have.
</details>

## Scenario-based

<details><summary>17. A penetration test finds that <code>/invoices/124</code> shows another customer's invoice.</summary>

Broken access control. Fix by including the owner in the query, and return 404. Then look for the same mistake elsewhere, check logs to see whether it was used, assess notification duties, and add tests with two users for every resource. Random IDs make guessing harder but are not a fix.
</details>

<details><summary>18. Marketing wants users to stay logged in for a year.</summary>

Discuss the risk per action. Long sessions are possible with rotation, a device list and reuse detection, combined with a fresh password or passkey check for payments and settings. Banking and shopping deserve different answers.
</details>

<details><summary>19. Your users table has leaked. What now?</summary>

Contain the source and preserve evidence. End all sessions, force resets with priority for weak or old hashes, rotate every secret that could have been exposed, inform users and authorities as required. Strong hashing buys time; it does not remove the duty to act.
</details>

## Debugging

<details><summary>20. The cookie is in the response, but the browser does not send it back.</summary>

Check <code>credentials: 'include'</code>, <code>Access-Control-Allow-Credentials</code> with an exact origin, <code>Secure</code> on plain HTTP, <code>SameSite</code> across different sites, and <code>Path</code>. The browser's network panel names the reason for blocked cookies.
</details>

<details><summary>21. Users are randomly logged out since rotation was introduced.</summary>

Probably parallel refreshes: several failed requests or tabs each refresh, and the second looks like theft. Share one refresh in the client, coordinate tabs, and allow a short window on the server that does not revoke. Confirm with the reuse events in the audit log.
</details>

<details><summary>22. What is wrong here?</summary>

```ts
const user = jwt.decode(token);
if (user.role === 'admin') showReport();
```

<code>decode</code> does not check the signature, so anyone can write their own admin token. Use verification with a fixed algorithm, issuer and audience.
</details>

<details><summary>23. OTP codes are limited to 5 attempts, yet accounts were broken into by guessing.</summary>

Either the limit is read, checked and then written, so parallel requests pass together, or a new code resets the count without a limit per account. Use an atomic decrement before comparing, plus an overall limit per account.
</details>

## Coding

| Task | Time | Reference |
| --- | --- | --- |
| Authentication middleware | 15 min | [auth.middleware.ts](code/src/auth/auth.middleware.ts) |
| Refresh rotation with reuse detection | 45 min | [session.service.ts](code/src/auth/session.service.ts) |
| OTP with attempts and expiry | 30 min | [auth.service.ts](code/src/auth/auth.service.ts) |
| Permission table and middleware | 20 min | [permissions.ts](code/src/auth/permissions.ts) |

## Architecture

<details><summary>24. Design login for a company with a web app, a mobile app and five services.</summary>

A central identity service, built or bought, using the authorization code flow with PKCE for both apps. It signs short access tokens with a private key and publishes public keys. Services verify locally and check permissions themselves. Refresh tokens rotate; mobile stores them in the system keychain. Services identify themselves to each other separately, not by passing user tokens around freely. Discuss revocation delay and what happens if the identity service is down.
</details>

<details><summary>25. Build your own authentication or buy it?</summary>

Compare the requirements: SSO, passkeys, compliance, data location, number of users. Buying brings maintained security and speed, but also cost per user and dependence. Building with mature libraries is reasonable for simple email and password needs if someone owns it long term. Either way, authorization rules remain yours.
</details>

[Back to the module](README.md) · [Track your progress](../PROGRESS.md)
