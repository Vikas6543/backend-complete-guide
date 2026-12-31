# Module 5: practical examples

## Small examples

| Command | Shows |
| --- | --- |
| `npm run ex src/examples/01-password-hashing.ts` | Why a slow hash matters |
| `npm run ex src/examples/02-jwt.ts` | JWTs are readable, but not editable |
| `npm run ex src/examples/03-server-sessions.ts` | A classic session login |

## The full flow with curl

Start the API ([setup](README.md#setup)). These commands are for Bash. In PowerShell, use an API client that keeps cookies.

```bash
A=http://localhost:3000/v1; J='content-type: application/json'
curl -s $A/auth/register -H "$J" -d '{"email":"you@example.com","name":"You","password":"correct horse battery"}'
```

Copy `registrationId` from the answer and the code from the server's output:

```bash
curl -s -c jar $A/auth/register/confirm -H "$J" -d '{"registrationId":"ID","code":"123456"}'
TOKEN="paste accessToken"
curl -s $A/users/me -H "authorization: Bearer $TOKEN"
curl -s -b jar -c jar -X POST $A/auth/refresh
```

Become a manager and create a product. No new login is needed, because the role is read from the database:

```bash
npm run set-role -- you@example.com manager
curl -s $A/products -H "$J" -H "authorization: Bearer $TOKEN" \
  -d '{"sku":"kb-1","name":"Keyboard","pricePaise":499900,"category":"keyboards"}'
```

Now play the thief:

```bash
cp jar stolen                                       # copy the cookie
curl -s -b jar -c jar -X POST $A/auth/refresh       # the user refreshes
sleep 11
curl -s -b stolen -X POST $A/auth/refresh           # 401, and an alarm in the log
curl -s -b jar -X POST $A/auth/refresh              # 401: the session is over for both
```

Delete `jar` and `stolen` afterwards.

## Reading guide

1. [app.ts](code/src/app.ts): how the parts are connected.
2. [auth.routes.ts](code/src/auth/auth.routes.ts): HTTP, cookies, and nothing else.
3. [auth.service.ts](code/src/auth/auth.service.ts): the flows. Notice how often a security decision is *a condition inside an update*.
4. [session.service.ts](code/src/auth/session.service.ts): rotation.
5. The tests, especially those named after an attack.

## Using it from React

```ts
let accessToken: string | null = null;                // memory only
let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${API}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (res.ok) { accessToken = (await res.json()).data.accessToken; return true; }
    if (res.status !== 409) break;                    // 409: another tab was faster
    await new Promise((r) => setTimeout(r, 300));
  }
  accessToken = null;
  return false;
}

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => {
    const headers = new Headers(init.headers);
    if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
    return fetch(`${API}${path}`, { ...init, headers });
  };
  const res = await send();
  if (res.status !== 401) return res;
  refreshing ??= refresh().finally(() => { refreshing = null; });  // one at a time
  return (await refreshing) ? send() : res;
}
```

This client code is a sketch and is not covered by the tests.

[Next: exercises](exercises.md)
