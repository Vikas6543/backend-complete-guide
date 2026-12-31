# Cheat sheet: Module 5

**Three questions per request:** who are you (401) → may your role do this (403) → is this record yours (404).

| Secret | Store as |
| --- | --- |
| Password | Argon2id |
| Long random token | SHA-256 hash |
| Short code (OTP) | HMAC with a key outside the database |
| TOTP secret | Encrypted (AES-GCM) |

| Attack | Defence |
| --- | --- |
| XSS steals a token | `HttpOnly` cookie, memory, CSP |
| CSRF | `SameSite`, `Origin` check |
| Stolen refresh token | Rotation and reuse detection |
| Credential stuffing | Leaked-password check, two-factor, limits |
| Account listing | Same answer, same timing |
| Session fixation | New ID at login |
| Forged JWT | Fixed algorithm, strong key, `iss`, `aud`, `exp` |
| OAuth login CSRF, replay, stolen code | `state`, `nonce`, PKCE |

**Cookie:** `__Secure-` name · `HttpOnly` · `Secure` · `SameSite=Strict` · narrow `Path` · no `Domain`.

**One-time values:** use up atomically · short life · count the attempt first · limit per account.

**Password reset:** same answer → hashed single-use token → end all sessions → notify → keep two-factor on.

**Log out everywhere:** raise `authVersion` in the same update as the password.

**Always test:** user B requesting user A's record.
