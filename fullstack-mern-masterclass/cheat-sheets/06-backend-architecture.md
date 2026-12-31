# Cheat sheet: Module 6

**Default choice:** modular monolith, folders per feature, one `index.ts` per module, a test for the borders.

| Style | Use when | Main risk |
| --- | --- | --- |
| MVC | Small CRUD | Fat controllers |
| Layered | Most APIs | Rules tied to the database |
| Clean | Complicated rules | Too many files |
| Modular monolith | New products, one to several teams | Borders decay |
| Microservices | Teams block each other, and operations are mature | Distributed monolith |

| Pattern | In one line | Example |
| --- | --- | --- |
| Repository | Collection of domain objects, hides storage | `MongoOrderRepository` |
| Service | One use case, no HTTP | `OrderService.place` |
| Dependency injection | Receive, do not fetch | `compose.ts` |
| Factory | Decides what to create | `createMailer(config)` |
| Singleton | One per *process* | Database client |
| Strategy | Interchangeable behaviour | `PaymentMethod` |
| Adapter | Foreign interface → ours | Provider's library |
| Observer | Tell whoever is interested | `EventBus` |

**SOLID:** one reason to change · add, do not edit · keep promises · ask for little · rules own the interface.

**Dependency rule:** infrastructure → application → domain. Never the other way.

**Need the answer now?** Direct call. **Can it happen later?** Event or job.

**Events:** past tense · outbox in the same transaction · at least once · idempotent receiver · any order.

**Calls:** timeout (inner shorter than outer) · retry only safe operations · back off with jitter · request ID · plan for failure.

**Jobs:** ID · small data · attempt limit · dead letters with an alert · own process.

**Webhooks:** raw body → signature → age → known ID? → queue → 200.

**Always ask:** what if the process stops between these two lines?
