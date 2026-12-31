# Module 5 theory, part 2: accounts and permissions

Lessons 9 to 15. [Part 1](theory.md) covers passwords, tokens and browser attacks.

---

## Lesson 9: Registration and OTP verification

**In simple terms.** Before creating an account, prove that the person can read that mailbox. We send a six-digit code (OTP, one-time password).

**A six-digit code is weak on purpose**, so that people can type it. Only one million values exist, so everything around it must be strict:

| Protection | Reason |
| --- | --- |
| 5 attempts per code | 5 in a million, instead of certainty |
| Attempt is used up **before** checking | Parallel guesses cannot exceed the limit |
| 15-minute life | Small window |
| Stored as a *keyed* hash (HMAC) | A plain hash of a million values is reversed instantly |
| `crypto.randomInt` | `Math.random` is predictable |

**An attack worth understanding.** Many implementations store "the current code for this email":

```mermaid
sequenceDiagram
  participant V as Victim
  participant S as Server
  participant A as Attacker
  V->>S: register, own password
  A->>S: register the same email, attacker's password
  S-->>V: two emails with codes
  V->>S: enters the newest code
  Note over S: Account confirmed with the ATTACKER's password
```

Here every registration has its own ID, and a code only works for *its* registration. No user record exists until the code is confirmed. [auth.test.ts](code/test/auth.test.ts) contains this attack.

**Do not reveal who has an account.** `/register` always answers 202 with an ID. If the email is taken, its owner receives "you already have an account". Login and password reset follow the same principle.

**Limit emails per address**, or your form becomes a tool for flooding someone's mailbox.

**Email, SMS or app?** SMS can be redirected through SIM-swap fraud and costs money per message, so it is the weakest. It is still very common for phone verification in India; Module 9 integrates it.

**Try it.** Change the code so that attempts are counted *after* the comparison. Which test fails?

**Interview check.** How would you secure a 6-digit OTP endpoint?

---

## Lesson 10: Password reset

**In simple terms.** A reset link is a temporary password for the account. Treat it like one.

```mermaid
sequenceDiagram
  participant U as User
  participant S as Server
  participant M as Mailbox
  U->>S: forgot password
  S-->>U: always the same answer
  S->>M: link with a 256-bit token
  U->>S: token and new password
  S->>S: use the token once
  S->>S: change password and end all sessions, in one update
  S->>M: "your password was changed"
```

**Details that matter**

1. Only the *hash* of the token is stored. A leaked database gives no working links.
2. 30 minutes, one use. Deleting it is the atomic step that decides who wins.
3. A weak new password is refused *before* the link is used up.
4. **All sessions end.** People often reset *because* someone else is in the account.
5. The token comes after `#` in the link. Browsers do not send that part to servers, so it stays out of logs and `Referer` headers.
6. The link is built from configuration, never from the request's `Host` header, which an attacker can set to receive the token.
7. A notification email lets the real owner react.
8. It does not turn off two-factor authentication. Otherwise the mailbox alone would be enough.

**Common mistakes.** Security questions. Emailing a new password. Reset tokens made from the time or user ID.

**Try it.** Request two links and use the first. Should the second still work? Find the line that decides.

**Interview check.** Review this design: "we email a JWT with the user ID, valid for 24 hours". *(Not single-use, too long, and cannot be revoked.)*

---

## Lesson 11: Two-factor authentication

**In simple terms.** Something you *know* (password) plus something you *have* (phone). A stolen password is then not enough.

**How TOTP works.** App and server share a secret. Both compute an HMAC of the current 30-second period and shorten it to six digits. Nothing is transmitted. [totp.ts](code/src/auth/totp.ts) implements it in a few lines and is tested against the values published in RFC 6238.

```mermaid
flowchart LR
  P["Password correct"] --> Q{"Two-factor on?"}
  Q -->|"no"| T["Tokens"]
  Q -->|"yes"| C["Challenge, 5 minutes<br/>NOT a token"]
  C --> K["Code from the app"] --> T
```

**Details that matter**

1. **The step after the password gives no access**, only a challenge. A common bug is to issue a normal token with `mfaPending: true` that some route forgets to check.
2. **Each code works once.** `lastStep` must increase, so a code seen over your shoulder is useless.
3. **Limits per account**, not only per challenge. Otherwise a new challenge gives five more guesses, again and again.
4. **The secret is encrypted**, not hashed, because the server needs it to calculate. The key is outside the database.
5. **Enabling requires a working code**, so that a failed scan does not lock someone out.
6. **Recovery codes**: shown once, stored as hashes, each used once.
7. **Every entrance is covered**, including Google login.

**Strength, weakest first:** SMS, TOTP, passkeys (WebAuthn). TOTP can still be phished: a fake page asks for the code and uses it at once. **Passkeys** are bound to the real domain and resist this. They are the direction of the industry and worth offering in new products.

**Lost phone and lost recovery codes?** Decide the support process *before* it happens. It is the usual target of social engineering.

**Try it.** Add the `uri` from setup to an authenticator app by turning it into a QR code locally. Never paste a secret into an online generator.

**Interview check.** Why encrypt a TOTP secret but hash a password?

---

## Lesson 12: OAuth 2.0 and Google login

**In simple terms.** *OAuth 2.0* lets an app act for you at another service without your password. *OpenID Connect* adds an identity on top: a signed *ID token* that says who you are. "Log in with Google" is OpenID Connect.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Our API
  participant G as Google
  B->>A: GET /auth/google
  A-->>B: redirect, and a cookie with state, nonce, verifier
  B->>G: log in, agree
  G-->>B: redirect back with a code and state
  B->>A: callback with code and state
  A->>A: does state match the cookie?
  A->>G: code, client secret, verifier
  G-->>A: ID token
  A->>A: check signature, issuer, audience, nonce
  A-->>B: our own session
```

**Each value stops one attack**

| Value | Without it |
| --- | --- |
| `state` | An attacker logs you into *their* account, and you save your data there |
| `nonce` | An old ID token is replayed |
| PKCE `verifier` | A stolen code can be exchanged by someone else |
| `aud` check | A token issued to another app opens yours |

**Identify by `sub`, never by email.** Emails change, and companies give addresses to new employees.

**The dangerous part is linking.** Someone with Google email `x@company.com` arrives, and a local account with that email exists. Same person? Only if Google really *controls* that address: `@gmail.com`, or a Workspace domain (`hd` is present). For other addresses the claim may be outdated, so we ask the user to log in with their password first. Linking on any matching email has caused real account takeovers.

**After login, forget Google's tokens** unless you need to call Google's APIs. Start your own session.

**Setup.** In Google Cloud Console, configure the consent screen, create an OAuth client of type "Web application", and register the exact redirect URI. Put the values in `.env`.

**Tested how?** [google.test.ts](code/test/google.test.ts) runs a small local provider that enforces PKCE. The real Google service was not contacted.

**Build or buy?** For real projects use [openid-client](https://github.com/panva/openid-client), or a full service such as Auth0, Clerk or Cognito. Buying saves work and brings passkeys and support, but costs money per user and makes leaving harder. For enterprise single sign-on, buying is often right.

**Try it.** Remove the `state` comparison and describe an attack in four steps.

**Interview check.** What is the difference between an access token and an ID token?

---

## Lesson 13: Roles, permissions and ownership

**In simple terms.** A user has a role. A role has permissions. Code asks for *permissions*.

```ts
if (user.role === 'admin' || user.role === 'manager') { … }  // repeated in 40 places
requirePermission('products:write')                           // one table decides
```

When "support may now edit products" arrives, the first style means a search through the code, and one place is always missed. The second is one line in [permissions.ts](code/src/auth/permissions.ts).

| Model | Decides by | Fits |
| --- | --- | --- |
| RBAC | Role | Most business apps |
| Permission-based | Role or user, to fine-grained permissions | Growing apps; custom roles |
| ABAC | Attributes: department, amount, time | Complex rules |
| ReBAC | Relationships: owner, member, parent folder | Sharing, as in Google Drive |

**Ownership completes it.** `canReadOrder` combines both: it is mine, *or* I have `orders:read-any`.

**Safest: put ownership into the query**, so forgetting it is difficult:

```ts
await sessions.updateOne({ _id: sessionId, userId }, …);
```

**404 or 403?** For another person's order we answer 404, identical to a missing one, so nobody can discover which IDs exist. For a missing *permission*, 403 is clear and harmless.

**Deny by default.** Put `router.use(requireAuth)` at the top of a protected router, so new routes are protected unless someone decides otherwise.

**Prevent escalation.** Nobody changes their own role. Registration refuses unknown fields such as `role`. The first admin is created by a script, not by an open endpoint.

**Test a matrix.** [access.test.ts](code/test/access.test.ts) tries every role against each action. Whoever adds a role must extend the table of expected results.

**Try it.** Add a `warehouse` role that may change stock but not prices. What is missing from the model?

**Interview check.** How would you let each customer company define its own roles?

---

## Lesson 14: Devices, sessions and logging out everywhere

**In simple terms.** Each login creates one session record. The list of records is the "your devices" page.

| Action | Implementation |
| --- | --- |
| Log out here | Revoke this session, clear the cookie |
| Log out another device | Revoke by ID *and* user ID |
| Log out everywhere | Increase `authVersion` on the user |
| Password changed | The same, in the same update |

**Why a number instead of revoking all records?** Every session stores the `authVersion` from when it began, and any mismatch is invalid. So changing the password and ending all sessions is **one atomic update**. It also closes a small gap: a login that checked the *old* password a moment ago creates a session with the old number, which is already worthless.

```mermaid
flowchart LR
  P["Reset password"] --> U["User: new hash, authVersion 4 → 5"]
  U --> S1["Phone session: 4 — invalid"]
  U --> S2["Laptop session: 4 — invalid"]
  U --> S3["New login: 5 — valid"]
```

**What to show users.** Device, approximate location, last use, and "this device". The user agent and IP address are hints, not proof. IP addresses are personal data in many countries, so set a retention period.

**Step-up.** For sensitive actions (password, two-factor, bank details) ask for the password again, as `#confirmPassword` does. A person who finds an unlocked laptop should not be able to take the account.

**Try it.** Allow at most five devices. What happens on the sixth login: refuse it, or end the oldest?

**Interview check.** A phone is stolen. What can the owner do, and how quickly does it take effect?

---

## Lesson 15: Account security

**In simple terms.** Most accounts are taken with *correct* passwords, leaked from other sites. This is *credential stuffing*.

| Attack | Defence |
| --- | --- |
| Credential stuffing | Leaked-password check, two-factor, limits, alerts on new devices |
| Guessing one account | Limit per account |
| One password against many accounts | Limit per IP, watch the overall failure rate |
| Listing accounts | Identical answers and timing |
| Phishing | Passkeys |

**Limits: per IP and per account.** Per IP alone fails against thousands of addresses. Per account alone lets anybody lock out a victim. We use both: a short wait of 15 minutes, never permanent locking, and a reset always works. The counter is in the database, so all instances share it.

**The honest trade-off:** an attacker can still annoy a known user by using up the ten attempts. Improve on that with a remembered-device cookie that has its own allowance, or a CAPTCHA after several failures.

**Leaked passwords.** The built-in list here is only a placeholder. A real service checks a large list, for example the range API of [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords), which receives only the first five characters of a hash.

**Tell users.** Emails about a new password, two-factor changes or a connected Google account are cheap, and often the first sign of an attack.

**Audit log.** [audit.ts](code/src/auth/audit.ts) records who, what, when and from where, but never passwords, tokens or codes. `refresh_token_reuse` is logged as a warning and deserves an alert.

**Remaining leak.** `forgot password` does a little more database work for existing accounts, so precise timing could reveal them. Moving that work to a background job (Module 7) closes it.

**Try it.** Write the query for "accounts with more than 20 failed logins in an hour".

**Interview check.** Login failures rise 50-fold overnight. What do you check, and what do you do?

---

## Official documentation

- OWASP cheat sheets: [forgot password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) · [multifactor](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html) · [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [credential stuffing](https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html)
- [OAuth 2.0 security best practice, RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) · [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [TOTP, RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) · [Passkeys](https://passkeys.dev/)

[Next: practical examples](practical-examples.md)
