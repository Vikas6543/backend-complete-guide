# Module 5: production guide

## Before real users

| In this module | In production | Module |
| --- | --- | --- |
| Emails printed to the console | A real provider, sent from a queue | 7, 9 |
| Secrets in `.env` | Secrets manager, rotated | 14 |
| IP limits in one process | Shared in Redis | 7 |
| Five common passwords | A large leaked-password list | Exercise 4 |
| Audit events in the app's database | Copied to protected log storage | 16 |

The server refuses to start in production with the console mailer, because that mailer writes secret codes to the logs.

## Domains

Put the frontend and API on one *site*, such as `shop.com` and `api.shop.com`, so that `SameSite=Strict` works. List the exact frontend origins in `CORS_ORIGINS`; the same list is used for the CSRF check.

## Rotating secrets

| Secret | If you simply replace it | Better |
| --- | --- | --- |
| `JWT_SECRET` | Access tokens fail; browsers refresh and continue | Accept both keys for 10 minutes |
| `DATA_KEY` | **All two-factor secrets become unreadable** | Store a key ID with each value; decrypt with the old, encrypt with the new |
| Google client secret | Google login fails until deployed | Create the second one first |

Plan the `DATA_KEY` procedure *before* launch, and keep a protected backup of the key.

## What to watch

| Signal | May mean |
| --- | --- |
| Failed logins rising | Credential stuffing |
| `refresh_token_reuse` | Stolen tokens, or a bug in your client |
| Many registrations from one network | Bots |
| Reset requests rising | An attack, or a broken login |
| 401 rate jumps after a deploy | You broke sessions |

## Hashing capacity

At 19 MB and tens of milliseconds each, 50 logins at once need about 1 GB and all CPU cores for a moment. Test with your expected peak. Limit concurrent hashes, and keep the login limiter in front.

## Incident example: "I did not order this"

**Report.** 40 customers in one hour report unknown orders.

**Evidence.** The audit log shows normal logins for all of them, from one hosting provider, one attempt per account, first try correct. So the passwords were known: *credential stuffing*. The per-account limit never triggered.

**Contain.** Block that network. End the sessions of accounts that logged in from it (raise `authVersion`), require a password reset, and hold unshipped orders.

**Communicate.** Tell affected users plainly. Involve legal colleagues: notification deadlines can be short.

**Prevent.** Leaked-password check at login, email confirmation for a new device, alerts on success rate *per network*, and two-factor offered at checkout.

**Lesson.** Each login looked perfectly valid. Only the pattern across accounts showed the attack, and the audit log made the pattern visible.

## Readiness checklist

- [ ] Every route has an access rule and a test for refusal
- [ ] HTTPS everywhere; cookies checked in a real browser
- [ ] Secrets in a manager, different per environment, with a rotation plan
- [ ] Limits shared between instances
- [ ] Real mailer with SPF, DKIM and DMARC
- [ ] Alerts on login failures and token reuse
- [ ] Support process for lost two-factor devices
- [ ] Retention periods for IP addresses and audit events
- [ ] An independent security review before launch

[Next: interview questions](interview-questions.md)
