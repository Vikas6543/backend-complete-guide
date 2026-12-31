# Module 4: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Model from queries | Copying a relational design | Joins everywhere |
| Put a limit on every array | Lists that grow forever | 16 MB, slow updates |
| Put conditions in the update filter | Read, check, write | Races |
| Unique index, handle 11000 | Checking first | Races |
| Equality, sort, range | Random field order | Reads thousands of extra keys |
| `lean()` for reads | Hydrating everything | CPU and memory |
| `runValidators: true` on updates | Assuming updates validate | They do not |
| `$match` and `$limit` early | `$lookup` first | Joins too much |
| Real dates, integer money | Strings and floats | Wrong sorting and sums |
| Create indexes in a deploy step | `autoIndex` in production | Every instance tries at once |
| One pool per process | Connecting per request | Slow, exhausts connections |

## Common mistakes

- Forgetting `{ session }` on one operation in a transaction.
- Sending email in a transaction callback or a hook.
- Hashing passwords only in `pre('save')`.
- `populate` without choosing fields.
- Treating replication as backup.
- Adding an index for each complaint, and never removing any.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Modelling, compound indexes, `explain`, atomic updates, unique indexes, pooling, tested backups |
| Useful | Transactions, aggregation, partial and TTL indexes, optimistic concurrency, contract tests |
| Optional for now | Sharding, change streams, time-series collections, `$jsonSchema` |

## Review checklist

- [ ] Which index serves this query? Has `explain` been checked with realistic data?
- [ ] Can any array or document grow without limit?
- [ ] What happens if this runs twice at the same moment?
- [ ] Do changes that belong together happen together?
- [ ] Is user input checked to be a plain value before it enters a filter?
- [ ] Can old and new versions of the app both read this data?
- [ ] Does the response expose stored fields that it should not?

[Next: production guide](production-guide.md)
