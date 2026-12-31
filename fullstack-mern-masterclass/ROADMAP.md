# Roadmap and learning schedule

The course has six phases. Each phase ends with something you can demonstrate, not just something you have read.

## Phase map

```mermaid
flowchart TD
  P1["Phase 1<br/>Runtime and API foundations<br/>Modules 1, 2, 3"]
  P2["Phase 2<br/>Data and identity<br/>Modules 4, 5"]
  P3["Phase 3<br/>Architecture and integrations<br/>Modules 6, 7, 8, 9"]
  P4["Phase 4<br/>Quality, security and packaging<br/>Modules 10, 11, 12"]
  P5["Phase 5<br/>Delivery and cloud<br/>Modules 13, 14"]
  P6["Phase 6<br/>Design and operations<br/>Modules 15, 16"]
  A["Project 1<br/>Authentication system"]
  C["Project 3<br/>Real-time chat"]
  E["Project 2<br/>E-commerce backend"]
  S["Project 4<br/>Production SaaS"]
  P1 --> P2 --> A --> P3 --> C --> E --> P4 --> P5 --> P6 --> S
```

Projects 2 and 3 swap order on purpose: chat needs only Modules 5, 7 and 8, while e-commerce also needs payments and idempotency from Module 9.

## Schedule

Estimates assume **12 focused hours a week** (about 90 minutes on weekdays plus one longer weekend session). They are planning figures, so adjust them after your first two modules. Totals: about 480 hours for modules and 170 for projects, or roughly 55 weeks.

| Weeks | Phase | Work | Hours |
| --- | --- | --- | --- |
| 1–3 | 1 | [Module 1: Advanced JavaScript and TypeScript for Backend](01-javascript-typescript/README.md) | 25 |
| 3–5 | 1 | [Module 2: Node.js – Complete Backend Development](02-nodejs/README.md) | 30 |
| 5–8 | 1 | [Module 3: Express.js – Backend API Development](03-expressjs/README.md) | 30 |
| 8–10 | 2 | [Module 4: MongoDB and Mongoose – Database Engineering](04-mongodb-mongoose/README.md) | 35 |
| 11–13 | 2 | [Module 5: Authentication and Authorization](05-authentication-authorization/README.md) | 35 |
| 13–16 | 2 | **[Project 1: Authentication and User Management System](projects/authentication-system/README.md)** | 30 |
| 16–18 | 3 | [Module 6: Backend Architecture and Design Patterns](06-backend-architecture/README.md) | 25 |
| 18–20 | 3 | [Module 7: Redis and Caching](07-redis-caching/README.md) | 20 |
| 20–21 | 3 | [Module 8: Real-Time Applications](08-realtime-applications/README.md) | 20 |
| 21–23 | 3 | **[Project 3: Real-Time Chat Application](projects/realtime-chat/README.md)** | 25 |
| 23–26 | 3 | [Module 9: Advanced Backend Engineering](09-advanced-backend/README.md) | 35 |
| 26–30 | 3 | **[Project 2: E-commerce Backend](projects/ecommerce-backend/README.md)** | 45 |
| 30–32 | 4 | [Module 10: Testing and Code Quality](10-testing/README.md) | 25 |
| 32–34 | 4 | [Module 11: Security – Production Level](11-security/README.md) | 25 |
| 34–36 | 4 | [Module 12: Docker and Containerization](12-docker/README.md) | 20 |
| 36–38 | 5 | [Module 13: CI/CD and DevOps](13-devops-cicd/README.md) | 25 |
| 38–43 | 5 | [Module 14: AWS Cloud Computing and Production Deployment](14-cloud-computing/README.md) | 60 |
| 43–47 | 6 | [Module 15: System Design – Beginner to Advanced](15-system-design/README.md) | 45 |
| 47–49 | 6 | [Module 16: Production Monitoring and Maintenance](16-monitoring-logging/README.md) | 25 |
| 49–55 | 6 | **[Project 4: Production-Level SaaS Application](projects/production-saas/README.md)** | 70 |

## If you are interviewing sooner

Do Modules 1 to 5, Project 1, then Modules 7, 10, 12 and the first half of 15. That is the subset most often tested for a 4–6 year full stack role. Come back for the rest: AWS and operations knowledge is what separates "can build it" from "can own it".

## Phase outcomes

1. **Runtime and API foundations.** You can build a well-structured, typed REST API.
2. **Data and identity.** Your API has a properly modelled database and real authentication.
3. **Architecture and integrations.** Your system handles caching, queues, real-time traffic and payments.
4. **Quality, security and packaging.** Your code is tested, audited and containerized.
5. **Delivery and cloud.** Your application deploys itself to AWS.
6. **Design and operations.** You can design large systems and keep them running.

## How to work through a module

1. Read `theory.md` one lesson at a time. Predict each code output before running it.
2. Run and modify the matching example.
3. Do the exercises without looking at the solutions.
4. Read `best-practices.md` and `production-guide.md`, then review code from your own job against them.
5. Answer `interview-questions.md` out loud. If you cannot explain an answer in two minutes, reread the lesson.
6. Tick the boxes in [PROGRESS.md](PROGRESS.md).
