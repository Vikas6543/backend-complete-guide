# Module 5: Authentication and Authorization

> **Status: written.** All code in `code/` is type-checked, tested and has been run on Node.js 24 with a real MongoDB. Google login is tested against a local stand-in, not against Google itself.

- **Phase:** 2 (Data and identity)
- **Estimated time:** 35 hours
- **Prerequisites:** Modules 3 and 4

You have built login forms and stored tokens. This module is about what stands behind them, and why each detail exists. Most of the details are there because somebody once attacked a system without them. So the tests here do not only log in: they steal tokens, guess codes, replay them, and try to take over accounts.

## Outcomes

1. Explain sessions and JWTs without slogans, and choose between them.
2. Store passwords safely.
3. Implement refresh-token rotation with theft detection.
4. Configure cookies, and defend against CSRF and XSS.
5. Build registration, reset, two-factor and Google login without the common holes.
6. Enforce permissions *and* ownership.
7. End sessions immediately, on one device or all.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Authentication vs authorization](theory.md#lesson-1-authentication-vs-authorization) | [auth.middleware.ts](code/src/auth/auth.middleware.ts) |
| 2 | [Password hashing](theory.md#lesson-2-password-hashing) | [passwords.ts](code/src/auth/passwords.ts), [example](code/src/examples/01-password-hashing.ts) |
| 3 | [Sessions vs JWT](theory.md#lesson-3-sessions-vs-jwt) | [example](code/src/examples/03-server-sessions.ts) |
| 4 | [JWT in depth](theory.md#lesson-4-jwt-in-depth) | [access-token.ts](code/src/auth/access-token.ts), [example](code/src/examples/02-jwt.ts) |
| 5 | [Refresh tokens, rotation and reuse detection](theory.md#lesson-5-refresh-tokens-rotation-and-reuse-detection) | [session.service.ts](code/src/auth/session.service.ts) |
| 6 | [Secure cookies](theory.md#lesson-6-secure-cookies) | [auth.routes.ts](code/src/auth/auth.routes.ts) |
| 7 | [CSRF](theory.md#lesson-7-csrf) | [auth.middleware.ts](code/src/auth/auth.middleware.ts) |
| 8 | [XSS and token storage](theory.md#lesson-8-xss-and-token-storage) | – |
| 9 | [Registration and OTP verification](theory-accounts.md#lesson-9-registration-and-otp-verification) | [auth.service.ts](code/src/auth/auth.service.ts) |
| 10 | [Password reset](theory-accounts.md#lesson-10-password-reset) | [auth.service.ts](code/src/auth/auth.service.ts) |
| 11 | [Two-factor authentication](theory-accounts.md#lesson-11-two-factor-authentication) | [totp.ts](code/src/auth/totp.ts) |
| 12 | [OAuth 2.0 and Google login](theory-accounts.md#lesson-12-oauth-20-and-google-login) | [google.ts](code/src/auth/google.ts) |
| 13 | [Roles, permissions and ownership](theory-accounts.md#lesson-13-roles-permissions-and-ownership) | [permissions.ts](code/src/auth/permissions.ts) |
| 14 | [Devices, sessions and logging out everywhere](theory-accounts.md#lesson-14-devices-sessions-and-logging-out-everywhere) | [session.service.ts](code/src/auth/session.service.ts) |
| 15 | [Account security](theory-accounts.md#lesson-15-account-security) | [audit.ts](code/src/auth/audit.ts) |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md) → **[Project 1](../projects/authentication-system/README.md)**

## Setup

```bash
cd code
npm install
npm test
```

To run the API, first copy `.env.example` to `.env`. Fill in `JWT_SECRET` and `DATA_KEY` with two *different* values from:

```bash
node -p "require('crypto').randomBytes(32).toString('base64')"
```

Then, in two terminals:

```bash
npm run db                      # terminal 1
npm run indexes && npm run dev  # terminal 2. In Windows PowerShell 5, run the two commands separately
```

Confirmation codes and reset links are printed in the server's output, because no real email is sent yet. For that reason the server refuses to start with `NODE_ENV=production`.

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node scripts/dev-db.mjs
node --env-file=.env --import tsx scripts/sync-indexes.ts
node --env-file=.env --import tsx src/server.ts
```

## Endpoints

| Method and path under `/v1` | Purpose |
| --- | --- |
| `POST /auth/register`, `/auth/register/confirm` | Sign up, confirm with a code |
| `POST /auth/login`, `/auth/login/mfa` | Log in, second factor |
| `POST /auth/refresh`, `/auth/logout`, `/auth/logout-all` | Token and session life |
| `GET /auth/sessions`, `DELETE /auth/sessions/:id` | Devices |
| `POST /auth/password/forgot`, `/reset`, `/change` | Passwords |
| `POST /auth/mfa/setup`, `/enable`, `/disable` | Two-factor settings |
| `GET /auth/google`, `/auth/google/callback` | Google login, when configured |
| `GET /users/me`, `PATCH /users/:id/role` | Profile, role management |
| `GET /orders/:id` | Shows the ownership rule |

## Before Module 6

Build **[Project 1](../projects/authentication-system/README.md)** now, while this is fresh. You are ready when you can explain, without notes, what happens step by step when a stolen refresh token is used.

[Previous: Module 4](../04-mongodb-mongoose/README.md) · [Next: Module 6](../06-backend-architecture/README.md) · [Roadmap](../ROADMAP.md)
