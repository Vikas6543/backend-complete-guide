# Module 3: practical examples

Start the API ([setup](README.md#setup)), then follow along in Bash. In PowerShell use `curl.exe`, or try the same calls at `/docs`.

```bash
KEY="the ADMIN_API_KEY from your .env"
API=http://localhost:3000
```

## 1. Create and read

```bash
curl -i $API/v1/products -H "x-api-key: $KEY" -H "content-type: application/json" \
  -d '{"sku":"kb-100","name":"Mechanical Keyboard","pricePaise":499900,"category":"keyboards","stock":5}'
```

Notice `201`, the `Location` header, and the SKU converted to `KB-100` by the schema.

## 2. Break it on purpose

| Try | Expect |
| --- | --- |
| Run the same command again | 409 `CONFLICT` |
| Remove the key | 401 `UNAUTHENTICATED` |
| Send `"pricePaise": "5"` and `"admin": true` | 400 with both problems listed |
| Send `{"sku":` | 400 `BAD_REQUEST` |
| `GET /v1/products/abc` | 400, the ID is not a UUID |
| `GET /v1/product` | 404 `ROUTE_NOT_FOUND` |

Copy a `requestId` from an answer and find it in the server's output.

## 3. Lists

```bash
curl "$API/v1/products?category=keyboards&sort=-pricePaise&limit=2&page=1"
curl "$API/v2/products?limit=2"
curl "$API/v2/products?limit=2&cursor=PASTE_NEXT_CURSOR"
```

Decode a cursor to see that it is not magic:

```bash
node -p "Buffer.from('PASTE_NEXT_CURSOR','base64url').toString()"
```

## 4. Upload

```bash
curl $API/v1/products/PRODUCT_ID/image -H "x-api-key: $KEY" -F image=@photo.png
```

Rename a text file to `fake.png` and upload that. The answer is 415, because the bytes are checked.

## 5. Read one request from start to finish

`PATCH /v1/products/:id` in the source:

```mermaid
sequenceDiagram
  participant C as Client
  participant M as Middleware
  participant R as route()
  participant S as ProductService
  participant D as Repository
  C->>M: PATCH
  M->>M: ID, headers, limit, JSON, API key
  M->>R: next()
  R->>R: validate params and body
  R->>S: update(id, body)
  S->>D: update(id, only the defined fields)
  D-->>S: product or null
  alt null
    S-->>M: throws NOT_FOUND
    M-->>C: 404
  else found
    S-->>R: product
    R-->>C: 200
  end
```

## 6. Tests as documentation

Read [products.test.ts](code/test/products.test.ts) and [platform.test.ts](code/test/platform.test.ts). They send real HTTP requests using Supertest, and each builds its own app, so order does not matter. The more interesting ones:

- the cursor test adds a product *during* paging;
- the error test uses a repository that throws a message containing a password, and checks that it never appears;
- the documentation test calls every documented route.

[Next: exercises](exercises.md)
