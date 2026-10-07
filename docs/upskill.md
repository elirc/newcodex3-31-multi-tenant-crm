# Multi-Tenant CRM Upskill Lab

This guide turns the CRM scaffold into a training lab for tenant isolation, scoped CRUD, soft deletes, and audit trails. It is written for a junior engineer working toward mid-level ownership: every claim points at a line you can open, and every exercise has a **Check** you can run or grep.

The codebase is small: a 57-line Express file and an 89-line Prisma schema that the running code does not use. This guide therefore spends more time on the schema as a design artifact than the other guides in this family do, and it says plainly which parts are design and which parts run.

## Contents

1. [Before You Start](#before-you-start)
2. [System Map](#system-map)
3. [Route Traces](#route-traces)
4. [Concept Chapters](#concept-chapters)
5. [Senior Review Findings](#senior-review-findings)
6. [Debugging Scenarios](#debugging-scenarios)
7. [Exercise Ladder](#exercise-ladder)
8. [Compared With The .NET Twin](#compared-with-the-net-twin)
9. [Interview Prep From This Code](#interview-prep-from-this-code)
10. [Verification Notes](#verification-notes)

## Before You Start

This repo is a standalone copy of `apps/31-multi-tenant-crm` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3).

- [server/src/index.ts](../server/src/index.ts) imports only `cors`, `express`, `helmet`, and `zod`. It does **not** import `@learning/shared`, yet [server/package.json](../server/package.json#L11) lists `@learning/shared` as a dependency, which only resolves inside the monorepo, so a standalone `npm install` is expected to fail on it (not run).
- [server/tsconfig.json](../server/tsconfig.json) extends `../../../tsconfig.base.json`. In the parent repo that base enables `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes` ([tsconfig.base.json](https://github.com/elirc/newcodex3/blob/main/tsconfig.base.json)).
- Express's `Request` type has no `tenantId` or `user` property, and this repo declares neither (the `user` augmentation lives in the shared package's [rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts), which is not imported). Reading the code, `tsc --noEmit` is expected to report errors at every `req.tenantId` and `req.user` use (lines 19, 20, 27, 32, 34, 40, 44, 49). Not run. `tsx` does not typecheck, so `npm run dev` could still start once dependencies resolve.
- No database is needed by the running code. The Prisma schema is design only, and [seed.ts](../server/prisma/seed.ts) exports a constant (`seedCrm`) without writing anything.

**Inferred commands (not run; from the newcodex3 root):**

| Goal | Command |
| --- | --- |
| Install | `npm install` |
| Run API (port 4031 unless `PORT`, [index.ts L57](../server/src/index.ts#L57)) | `npm run dev -w @learning/multi-tenant-crm-server` |
| Run UI | `npm run dev -w @learning/multi-tenant-crm-client` |
| Typecheck (expected to fail, see above) | `npm run typecheck -w @learning/multi-tenant-crm-server` |

Because the handlers only touch two arrays, the whole API can be reproduced in a scratch file as plain functions and exercised with `node --test` (Level 2 of the ladder).

## System Map

```text
client/src/App.tsx            3 hard-coded deals, "Tenant: acme", "Scoped query guard active" (static text)

server/src/index.ts           helmet, cors() with no origin restriction, express.json()
  in-memory: deals[] (2 seeded, both tenant-acme), auditEvents[]
  middleware L18-L22          req.tenantId = x-tenant-id ?? "tenant-acme"; req.user.id = x-user-id ?? "user-1"
  GET    /api/deals           tenant filter + not deleted
  POST   /api/deals           zod, create in caller's tenant, audit
  PATCH  /api/deals/:id/stage zod enum, tenant-scoped lookup, audit
  DELETE /api/deals/:id       tenant-scoped lookup, set deletedAt (no audit)
  GET    /api/audit           every audit event, all tenants

server/prisma/schema.prisma   Tenant, Member, Company, Contact, Deal, AuditEvent (not used by index.ts)
```

| File | Lines | Runs? |
| --- | --- | --- |
| [server/src/index.ts](../server/src/index.ts) | 57 | Yes (in memory) |
| [server/prisma/schema.prisma](../server/prisma/schema.prisma) | 89 | No, design only |
| [server/prisma/seed.ts](../server/prisma/seed.ts) | 5 | No writes |
| [client/src/App.tsx](../client/src/App.tsx) | 32 | Static mock |

## Route Traces

### The tenant middleware

[index.ts L18-L22](../server/src/index.ts#L18-L22) sets `req.tenantId` from `x-tenant-id` (default `tenant-acme`) and `req.user` from `x-user-id` (default `user-1`) with `roles: ["admin"]`. Nothing checks that the user belongs to the tenant: the `Member` model ([schema.prisma L30-L38](../server/prisma/schema.prisma#L30-L38)) that would answer that question is never consulted. Changing one header switches tenants.

### GET /api/deals

[L26-L28](../server/src/index.ts#L26-L28) returns deals where `tenantId` matches and `deletedAt` is not set. Both seeded deals belong to `tenant-acme` ([L12-L15](../server/src/index.ts#L12-L15)), so a request without headers sees both and `x-tenant-id: tenant-globex` sees none (verified in Exercise 4).

### POST /api/deals

[L30-L36](../server/src/index.ts#L30-L36):

1. zod: `title` at least 3 characters, `amountCents` a positive integer, `ownerUserId` any string ([L31](../server/src/index.ts#L31)). zod strips any other keys, so a client cannot inject `tenantId` or `stage`.
2. The new deal takes `tenantId` from the request context and `stage: "LEAD"` ([L32](../server/src/index.ts#L32)). Ids are `deal-${deals.length + 1}`: global and sequential across tenants, so they reveal how many deals exist in the whole system.
3. Push the deal and an audit event `{ tenantId, actorId, action: "deal.created", entityId, diff: deal }` ([L33-L34](../server/src/index.ts#L33-L34)). The "diff" is the entire new object.
4. `201` with the deal.

`ownerUserId` is not checked against the tenant's members, so a deal can be owned by a user from another tenant or by nobody real.

### PATCH /api/deals/:dealId/stage

[L38-L46](../server/src/index.ts#L38-L46): zod enum of the five stages ([L39](../server/src/index.ts#L39)); look up by id **and** tenant ([L40](../server/src/index.ts#L40)), so another tenant's deal is a 404, not a 403; record `{ previous, next }` as the diff ([L42-L44](../server/src/index.ts#L42-L44)). The lookup does not exclude soft-deleted deals, so a deleted deal can still be moved to `WON` (verified). Any stage can follow any other.

### DELETE /api/deals/:dealId

[L48-L53](../server/src/index.ts#L48-L53): tenant-scoped lookup, set `deletedAt` to now, `204`. No audit event is written, and deleting an already-deleted deal succeeds again and moves its `deletedAt` forward.

### GET /api/audit

[L55](../server/src/index.ts#L55): `res.json(auditEvents)`. No tenant filter. Any caller in any tenant sees every tenant's audit log, including the full contents of every created deal through `diff` (verified in Exercise 6). This is the most important bug in the file because it is exactly the class of mistake the app exists to teach.

### Errors

There is no error middleware. A zod failure throws synchronously inside a route; Express 4 catches synchronous throws and its default handler responds 500, with an HTML page that includes the stack trace unless `NODE_ENV` is `production` **(verify for your Express version)**. Unknown deals return a bare `404` via `res.sendStatus`.

## Concept Chapters

### 1. Three layers of tenant isolation

Multi-tenant systems that share one database can enforce isolation at three layers. This repo touches the first two:

| Layer | What it means | In this repo |
| --- | --- | --- |
| Application filter | Every query includes `tenantId = current tenant` | `index.ts` L27, L40, L49; missing at L55 |
| Schema | `tenantId` on every customer-owned row; unique and foreign keys include it | `schema.prisma`; partially (Concept 2) |
| Database policy | PostgreSQL row-level security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY` plus a `CREATE POLICY ... USING ("tenantId" = current_setting('app.tenant_id'))`) | Not present |

Application filters are necessary but rely on every developer remembering them on every query, which L55 shows is not a safe assumption. Row-level security makes the database refuse rows from other tenants even when a query forgets the filter; the app sets the tenant per transaction with `SET LOCAL app.tenant_id = ...`. With Prisma that means running `$executeRaw` for the `SET LOCAL` inside an interactive transaction before the queries.

Where the tenant comes from matters as much as how it is applied. Here it is a request header ([L19](../server/src/index.ts#L19)); in production it is derived from the authenticated user's membership (a session or token claim listing allowed tenants), and a header or subdomain only *selects* among tenants the user already belongs to.

### 2. Reading the schema as a tenancy design

What the schema gets right:

- Every customer-owned model has a `tenantId` with `onDelete: Cascade` from `Tenant` (Company [L42-L43](../server/prisma/schema.prisma#L42-L43), Contact [L55-L56](../server/prisma/schema.prisma#L55-L56), Deal [L68-L69](../server/prisma/schema.prisma#L68-L69), AuditEvent [L81-L82](../server/prisma/schema.prisma#L81-L82)).
- Uniqueness is per tenant: `Member @@unique([tenantId, email])` ([L37](../server/prisma/schema.prisma#L37)) and `Contact @@unique([tenantId, email])` ([L63](../server/prisma/schema.prisma#L63)) let two customers each have a contact `pat@example.com`.
- `Company @@index([tenantId, deletedAt])` ([L50](../server/prisma/schema.prisma#L50)) matches the "live rows in my tenant" query.

What it gets wrong or leaves open:

- **Cross-tenant references are possible.** `Contact.companyId` references `Company.id` alone ([L57-L58](../server/prisma/schema.prisma#L57-L58)), as does `Deal.companyId` ([L70-L71](../server/prisma/schema.prisma#L70-L71)). Nothing stops a tenant-A contact from pointing at a tenant-B company. The standard fix is a composite key: make `(tenantId, id)` unique on `Company` and reference it with `fields: [tenantId, companyId], references: [tenantId, id]`, so the database guarantees both rows share a tenant.
- **Missing indexes.** `Deal` and `AuditEvent` have no index on `tenantId` at all, though every query filters by it. `Deal` would want `@@index([tenantId, stage])` for the pipeline and `AuditEvent` `@@index([tenantId, createdAt])` for the log.
- **Soft delete versus uniqueness.** `Contact @@unique([tenantId, email])` counts soft-deleted rows, so after deleting a contact you cannot create a new one with the same email (Concept 3).
- **Untyped roles and actors.** `Member.role` is a free `String` ([L35](../server/prisma/schema.prisma#L35)); `Deal.ownerUserId` and `AuditEvent.actorId` are plain strings with no relation to `Member`, so they can reference anyone.
- **Money as `Int` cents** ([L73](../server/prisma/schema.prisma#L73)) caps a deal at 2,147,483,647 cents (about $21.4 million); a `BigInt` or `Decimal` is safer for B2B pipelines.

### 3. Soft delete is a product feature

Setting `deletedAt` hides a row, but a complete design answers four more questions:

1. **Visibility:** every read path must exclude deleted rows. `GET /api/deals` does ([L27](../server/src/index.ts#L27)); `PATCH` does not ([L40](../server/src/index.ts#L40)).
2. **Uniqueness:** a partial unique index (`CREATE UNIQUE INDEX ... ON "Contact" ("tenantId", email) WHERE "deletedAt" IS NULL`) lets a deleted row coexist with a new live one. Prisma cannot declare partial indexes; they go in a raw migration.
3. **Restore:** an endpoint that clears `deletedAt`, which may itself conflict with a new live row created since.
4. **Purge:** a retention policy that hard-deletes after N days, often required by privacy rules, and its effect on audit records that reference the row.

### 4. What an audit event should contain

The code's events have tenant, actor, action, entity id, and a diff ([L34](../server/src/index.ts#L34), [L44](../server/src/index.ts#L44)); the schema adds `entity` and `createdAt` ([schema.prisma L79-L89](../server/prisma/schema.prisma#L79-L89)). Compare with what reviewers expect:

| Property | Code | Note |
| --- | --- | --- |
| Tenant | Yes | Required for scoping the read side, which L55 ignores |
| Actor | Yes, from a header | Untrusted until authentication exists |
| Timestamp | No (in memory) | Schema has `createdAt` |
| Entity type | No (in memory) | Schema has `entity` |
| Before and after | Stage change yes; create stores the whole object | Delete writes nothing |
| Durability | In-memory array | Lost on restart |
| Immutability | Mutable array, objects shared with live data | The create event's `diff` is the **same object** as the deal ([L32-L34](../server/src/index.ts#L32-L34)), so later stage changes and deletes rewrite history inside the old audit event |

That last row is subtle and verified: after a stage change, the `deal.created` event's `diff.stage` shows the new stage. Audit events must store a copy (`structuredClone(deal)` or a JSON snapshot).

## Senior Review Findings

**1. The audit log is global.** [L55](../server/src/index.ts#L55) returns every tenant's events, including complete deal objects. Verified. *Fix:* `auditEvents.filter((e) => e.tenantId === req.tenantId)`, and an isolation test for every list endpoint.

**2. Tenant comes from an unauthenticated header.** [L19](../server/src/index.ts#L19). Any caller can read and modify any tenant. *Fix:* authenticate, load memberships, and accept a tenant selector only if it is one of them.

**3. Audit history is mutable.** The create event's `diff` references the live deal object ([L32-L34](../server/src/index.ts#L32-L34)). Verified that a later `PATCH` changes the stored diff. *Fix:* snapshot on write.

**4. Deletes are not audited, and deleted deals can still be modified.** [L48-L53](../server/src/index.ts#L48-L53) writes no event; [L40](../server/src/index.ts#L40) does not exclude deleted deals. Verified. *Fix:* audit `deal.deleted`, exclude `deletedAt` from mutation lookups, and make delete idempotent (return 404 or 204 without changing `deletedAt`).

**5. Cross-tenant foreign keys are allowed by the schema.** Concept 2. *Fix:* composite `(tenantId, id)` references.

**6. Validation errors leak stack traces.** No error middleware; Express's default handler answers 500 with HTML including the stack outside production **(verify)**. *Fix:* an error handler mapping `ZodError` to 400 JSON.

**7. CORS is open to every origin.** `cors()` with no options ([L8](../server/src/index.ts#L8)) allows any website to call the API from a browser. Every sibling app restricts the origin. *Fix:* `cors({ origin: process.env.WEB_ORIGIN })`.

**8. `ownerUserId` is unchecked.** [L31](../server/src/index.ts#L31) accepts any string. *Fix:* require a member of the current tenant.

**9. No stage rules.** Any transition is accepted ([L39-L43](../server/src/index.ts#L39-L43)), including reopening `WON` deals. *Fix:* a transition table; audit reopenings explicitly.

**10. The repo does not typecheck as written.** `req.tenantId` and `req.user` are undeclared (see Before You Start). *Fix:* a `declare global { namespace Express { interface Request { tenantId: string; user: { id: string; email: string; roles: string[] } } } }` in a `types.d.ts`, or a typed context object.

**11. The schema and the code have drifted apart.** The schema has `Company`, `Contact`, `Member`, and `AuditEvent.entity`; the code has none of them, and the in-memory `Deal` type ([L11](../server/src/index.ts#L11)) has no `companyId`. *Fix:* wire Prisma in, or label the schema as a target design (this guide does the latter).

**12. Ids enumerate the whole system.** `deal-${deals.length + 1}` ([L32](../server/src/index.ts#L32)) is global and sequential; any tenant learns the total number of deals across all tenants from its next id. Verified (a first deal in a new tenant gets `deal-3`). *Fix:* random ids (cuid, as the schema already uses).

## Debugging Scenarios

**"A customer reports seeing another company's deal titles in their activity feed."** Check the audit endpoint first: it has no tenant filter (Finding 1). Then check every list endpoint for the same omission.

**"An old audit entry shows a deal as WON on the day it was created."** The created event shares the live deal object (Finding 3).

**"A deleted deal shows up as WON in reports."** `PATCH` does not skip deleted deals (Finding 4), and the reports may not filter `deletedAt`.

**"Creating a deal with a two-letter title returns an HTML error page."** The zod failure reached Express's default error handler (Finding 6).

**"We cannot re-add a contact we deleted last week."** The per-tenant unique email still counts the soft-deleted row (Concept 3).

**"A contact's company belongs to a different customer."** The schema allows it (Finding 5).

## Exercise Ladder

### Level 1: Read and locate

**Exercise 1: Every tenant filter.**
**Check:** `grep -n "tenantId === req.tenantId" server/src/index.ts` prints lines 27, 40, and 49. Line 55 (`/api/audit`) is missing from that list.

**Exercise 2: Every audit write.**
**Check:** `grep -n "auditEvents.push" server/src/index.ts` prints lines 34 and 44; neither is in the delete handler (lines 48 to 53).

**Exercise 3: Schema without runtime.**
**Check:** `grep -rn "prisma" server/src` prints nothing, and `grep -c "deletedAt" server/prisma/schema.prisma` prints `4` (three columns and one index).

### Level 2: Reproduce the API as plain functions

Create `crm.test.mjs`. This harness keeps the handlers' logic from [index.ts L11-L55](../server/src/index.ts#L11-L55) but replaces Express with function calls whose first argument is the request headers:

```js
import test from "node:test";
import assert from "node:assert/strict";

function makeApp() {
  const deals = [
    { id: "deal-1", tenantId: "tenant-acme", title: "Northwind rollout", amountCents: 8400000, stage: "QUALIFIED", ownerUserId: "user-1" },
    { id: "deal-2", tenantId: "tenant-acme", title: "Contoso expansion", amountCents: 3100000, stage: "PROPOSAL", ownerUserId: "user-2" },
  ];
  const auditEvents = [];
  const ctx = (h = {}) => ({ tenantId: h["x-tenant-id"] ?? "tenant-acme", user: { id: h["x-user-id"] ?? "user-1" } });
  return {
    deals, auditEvents,
    list: (h) => { const r = ctx(h); return deals.filter((d) => d.tenantId === r.tenantId && !d.deletedAt); },
    create: (h, input) => { const r = ctx(h); const deal = { id: `deal-${deals.length + 1}`, tenantId: r.tenantId, stage: "LEAD", ...input };
      deals.push(deal); auditEvents.push({ tenantId: r.tenantId, actorId: r.user.id, action: "deal.created", entityId: deal.id, diff: deal }); return deal; },
    stage: (h, id, stage) => { const r = ctx(h); const deal = deals.find((d) => d.id === id && d.tenantId === r.tenantId); if (!deal) return 404;
      const previous = deal.stage; deal.stage = stage;
      auditEvents.push({ tenantId: r.tenantId, actorId: r.user.id, action: "deal.stage_changed", entityId: deal.id, diff: { previous, next: stage } }); return deal; },
    remove: (h, id) => { const r = ctx(h); const deal = deals.find((d) => d.id === id && d.tenantId === r.tenantId); if (!deal) return 404;
      deal.deletedAt = new Date().toISOString(); return 204; },
    audit: () => auditEvents,
  };
}
```

**Exercise 4: Tenant switching by header.**
**Check:** `makeApp().list({}).length === 2` and `makeApp().list({ "x-tenant-id": "tenant-globex" }).length === 0`; a `stage` or `remove` call for `deal-1` from `tenant-globex` returns `404`.

**Exercise 5: Deleted but still editable.**
**Check:** after `remove({}, "deal-1")`, `list({})` has length 1, `stage({}, "deal-1", "WON").stage === "WON"`, and the audit actions are exactly `["deal.stage_changed"]` (no delete event).

**Exercise 6: The audit leak.**
**Check:** after `create({ "x-tenant-id": "tenant-globex" }, { title: "Secret Globex deal", amountCents: 100, ownerUserId: "u9" })`, `audit()[0].tenantId === "tenant-globex"` and `audit()[0].diff.title === "Secret Globex deal"`, although the next caller may be `tenant-acme`.

**Exercise 7: Mutable history.**
**Check:** create a deal, then `stage(...)` it to `WON`; the first audit event's `diff.stage` is now `"WON"`, not `"LEAD"`.

**Exercise 8: Enumerable ids.**
**Check:** the first deal created by `tenant-globex` on a fresh app has id `"deal-3"`.

### Level 3: Fix the harness

**Exercise 9: Scope the audit read.** **Check:** your `audit(h)` filters by `ctx(h).tenantId`; Exercise 6 now shows zero events for `tenant-acme` and one for `tenant-globex`.

**Exercise 10: Snapshot and audit deletes.** **Check:** create events store `structuredClone(deal)`, Exercise 7's first event keeps `stage: "LEAD"`, and `remove` pushes `deal.deleted` with `{ deletedAt }`.

**Exercise 11: Membership-based tenancy.** **Check:** add `members = [{ userId: "user-1", tenantId: "tenant-acme" }]`; `ctx` throws a 403-style error when the requested tenant is not one of the user's memberships, and `list({ "x-user-id": "user-1", "x-tenant-id": "tenant-globex" })` throws.

**Exercise 12: Restore with conflict detection.** **Check:** your `restore(h, id)` clears `deletedAt` only for a deleted deal in the caller's tenant, returns `409` if a live deal with the same title exists in that tenant (a stand-in for a unique constraint), and writes `deal.restored`.

### Level 4: Design on paper (no source edits)

**Exercise 13: Composite foreign keys.** **Check:** your Prisma change adds `@@unique([tenantId, id])` to `Company` and changes `Contact.company` to `@relation(fields: [tenantId, companyId], references: [tenantId, id])`, and you explain why the database then rejects a cross-tenant link.

**Exercise 14: Row-level security.** **Check:** your migration enables RLS on `Deal`, creates a policy comparing `"tenantId"` to `current_setting('app.tenant_id')`, and your request flow runs `SET LOCAL app.tenant_id` inside the same transaction as the queries (and says why a pooled connection makes `SET` without `LOCAL` dangerous).

**Exercise 15: Partial unique index.** **Check:** your raw SQL creates a unique index on `("tenantId", email)` for `Contact` `WHERE "deletedAt" IS NULL`, and you note that Prisma cannot express it in `schema.prisma`.

## Compared With The .NET Twin

The twin ([elirc/newcodex3-31-multi-tenant-crm-net](https://github.com/elirc/newcodex3-31-multi-tenant-crm-net)) is one `Program.cs` with the same routes. Read from source; not run.

| Concern | This TypeScript app | .NET twin |
| --- | --- | --- |
| Tenant source | `x-tenant-id` header, default `tenant-acme` | Same header and default |
| Actor | `x-user-id` header, default `user-1` | Hard-coded `user-demo` in every audit event |
| Seed | Two deals, both `tenant-acme` | Three deals, including `tenant-other` "Hidden tenant deal" to make isolation visible |
| Audit read | All tenants | Filtered by the caller's tenant |
| Delete | Not audited; repeatable | Audited (`deal.deleted`); a second delete is 404 |
| Stage change on deleted deal | Allowed | 404 (lookup excludes deleted) |
| Create audit diff | Whole live object (mutable) | New anonymous object with title and amount |
| Validation | zod: title min 3, positive int amount | None (record binding only) |
| Error handling | Express default handler | Framework binding errors |
| CORS | `cors()` open | Any origin, header, method |
| Schema design | Prisma schema with companies, contacts, members | None |

This is the one pair in the family where the .NET twin is the safer runtime: it fixes Findings 1, 3, and 4. Porting those three behaviours back is Level 3 of the ladder.

## Interview Prep From This Code

- **"How do you prove a tenant cannot read another tenant's data?"** An isolation test per endpoint, built like Exercise 6, plus row-level security as a backstop (Concept 1). Then show Finding 1 as the bug such a test catches.
- **"Why are global unique constraints usually wrong in SaaS?"** `Contact @@unique([tenantId, email])`; then the soft-delete twist (Concept 3).
- **"What's wrong with a nullable `deletedAt`?"** Visibility, uniqueness, restore, purge (Concept 3) and Finding 4.
- **"Design an audit log."** Concept 4's table, especially immutability (Finding 3).
- **"Where should the tenant id come from?"** Authenticated membership, with a selector, never a bare header (Finding 2).

## Verification Notes

Refined on 2026-10-06 against the code at this commit; line references were read from source. Findings 1, 3, 4, and 12 and Exercises 4 to 8 were reproduced by running the handler logic from `index.ts` as plain functions with `node --test` on Node 22 (7 tests, all passing). Level 1 greps were run. Nothing was installed; Express, Prisma, PostgreSQL, and `tsc` were not run, so the typecheck failure and the default error page are expectations from reading the code and are marked accordingly.

**Expansion cap:** this repository has 57 lines of running server code and an unused 89-line schema. The guide covers every route, every schema model, and every behaviour that can be verified; going further would mean inventing features the code does not have.
