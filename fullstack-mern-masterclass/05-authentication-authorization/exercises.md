# Module 5: exercises

## Exercise 1: security review (45 min)

Find at least ten problems.

```ts
app.post('/login', async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) return res.status(404).json({ error: 'No such user' });
  if (md5(req.body.password) !== user.password) return res.status(401).json({ error: 'Wrong password' });
  const token = jwt.sign({ user }, 'secret123');
  res.cookie('token', token);
  res.json({ token, user });
});
app.get('/orders/:id', auth, async (req, res) => res.json(await Order.findById(req.params.id)));
app.post('/reset', async (req, res) => {
  const code = Math.floor(Math.random() * 10000);
  await User.updateOne({ email: req.body.email }, { resetCode: code });
  await sendMail(req.body.email, `https://${req.headers.host}/reset?code=${code}`);
  res.json({ code });
});
```

<details><summary>Answers</summary>

1. Different answers reveal which accounts exist.
2. MD5: fast, and no salt.
3. Operator injection: `email: { "$ne": null }`.
4. Weak secret in the source code.
5. The JWT contains the whole user, including the password hash.
6. No expiry.
7. A cookie without `HttpOnly`, `Secure` or `SameSite`.
8. The response contains the user with the hash.
9. No limit on attempts.
10. Orders without an ownership check.
11. Reset code: predictable random numbers.
12. Only 10,000 values, with no attempt limit and no expiry.
13. The code is stored in plain text.
14. The link uses the `Host` header.
15. The code is returned in the response: anyone can reset any account.
16. The code is in the query string, so it reaches logs.

</details>

## Exercise 2: predict the outcome (20 min)

1. A user changes their password on the laptop. What happens to the phone's access token, which is valid for 8 more minutes?
2. A thief uses a stolen refresh token *after* the user has refreshed. Who is logged out?
3. A manager is demoted while creating products. When does it take effect?
4. Two tabs call `/refresh` in the same millisecond. Which statuses?

<details><summary>Answers</summary>

1. The next request gives 401, because `authVersion` no longer matches. 2. Both: reuse ends the session. 3. On the next request. 4. 200 and 409; the second retries with the new cookie.

</details>

## Exercise 3: device limit (60 min)

Allow five active sessions per user. On the sixth login, end the least recently used one. Two logins at the same moment must not leave six.

## Exercise 4: leaked-password check (60 min)

Use the Pwned Passwords range API. Send only the first five characters of the SHA-1 hash. Use a one-second timeout. If the service is down, decide whether to allow or refuse, and write down why. Test with a fake server, not with the real one.

## Exercise 5: change email (90 min)

Design and build it. Think about: password confirmation, proving the new address, telling the *old* address, undoing it, an address that is already in use, and Google accounts.

## Exercise 6: friendly Google errors (30 min)

When Google login fails, the user currently sees JSON on the API's domain. Redirect to `${APP_URL}/login#error=...` with a fixed list of error codes. Why must you never redirect to an address taken from the query?

<details><summary>Answer</summary>That would be an <em>open redirect</em>: a link on your trusted domain that leads to a phishing page.</details>

## Exercise 7: document the API (60 min)

Add the authentication endpoints to [openapi.ts](code/src/docs/openapi.ts), using the same schemas that validate them.

---

## Major project

Now build [Project 1: Authentication and User Management](../projects/authentication-system/README.md) **from an empty folder**. Use this module as a reference when you are stuck, but do not copy whole files. Writing the rotation and the tests yourself is what makes the interview answers natural.

[Next: best practices](best-practices.md)
