# Module 5: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Argon2id, or bcrypt | SHA-256, MD5, your own scheme | Fast hashes are guessed quickly |
| Hash stored tokens | Plain text | A leaked database would be a set of keys |
| Refresh token in an `HttpOnly` cookie | `localStorage` | XSS can carry it away |
| Rotate and detect reuse | One token for 30 days | Theft stays invisible |
| Name the JWT algorithm in code | Trusting the header | `none` and confusion attacks |
| Same answer for known and unknown emails | "No such user" | Reveals customers |
| Count attempts before checking | After | Parallel guessing |
| End sessions when a password changes | Leaving them | The attacker stays in |
| Ask for permissions | `role === 'admin'` everywhere | One is always missed |
| Ownership in the query | Fetch, then hope | Broken access control |
| Identify Google users by `sub` | By email | Addresses change hands |

## Common mistakes

- Secrets committed, or the same secret in staging and production.
- Two-factor that Google login or password reset bypasses.
- A pre-login token that some route accepts.
- Reset links built from the `Host` header.
- Tokens or codes in logs, URLs or error reports.
- Permanent account locking, which attackers use against your users.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Strong hashing, secure cookies, ownership checks, limits, session revocation, safe reset |
| Useful | Rotation with reuse detection, TOTP, audit log, device list, leaked-password check |
| Increasingly expected | Passkeys |
| Depends on the product | Social login, SSO (SAML or OIDC), custom roles |

## Review checklist

- [ ] Does each new route state who may use it? Is there a test for someone who may *not*?
- [ ] Can user A reach user B's record by changing an ID?
- [ ] Does any answer or timing reveal whether an account exists?
- [ ] Is each secret, token or code absent from logs?
- [ ] Is each one-time value consumed atomically?
- [ ] What happens when this is sent 100 times in parallel?
- [ ] After a password change, what still works?

[Next: production guide](production-guide.md)
