# Multi-Tenant CRM Upskill Lab

This guide turns the CRM into a training lab for tenant isolation, scoped CRUD, ownership models, soft deletes, audit trails, and SaaS data safety.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/multi-tenant-crm-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/multi-tenant-crm-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/multi-tenant-crm-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma) - tenants, members, companies, contacts, deals, audit events.
2. [index.ts](../server/src/index.ts) - tenant middleware, scoped deal routes, soft delete, audit writes.
3. [App.tsx](../client/src/App.tsx) - pipeline UI and tenant context.
4. [seed.ts](../server/prisma/seed.ts) - realistic starter data shape.

## Key Flows

### Flow: Tenant-Scoped Deal List

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Resolve tenant | Middleware | [index.ts](../server/src/index.ts) | Reads `x-tenant-id` and attaches `req.tenantId` | Header spoofing without real auth |
| Query records | API | [index.ts](../server/src/index.ts) | Filters deals by tenant and non-deleted state | Tenant leak if filter omitted |
| Render pipeline | UI | [App.tsx](../client/src/App.tsx) | Groups visible deals by stage | Empty states need polish |

### Flow: Change Deal Stage

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Validate input | API | [index.ts](../server/src/index.ts) | Zod restricts stage values | Business rules still shallow |
| Scope lookup | API | [index.ts](../server/src/index.ts) | Finds deal inside current tenant | Missing tenant scope is critical |
| Audit write | Domain | [index.ts](../server/src/index.ts) | Stores previous and next stage | Audit is in-memory in scaffold |

## Stack Mastery

**Tenant isolation:** [schema.prisma](../server/prisma/schema.prisma) puts `tenantId` on customer-owned data. Mid-level engineers should instinctively ask “where is tenant scope enforced?”

**Scoped uniqueness:** Contact email uniqueness is per tenant, not global. This mirrors real SaaS, where two customers can have the same contact email.

**Soft deletes:** Soft delete is not just hiding rows. You need restore, purge, uniqueness behavior, search visibility, and audit expectations.

**Audit trails:** CRM changes are customer-facing business records. Stage moves, owner changes, deletes, restores, and imports should be auditable.

## Pattern Cards

### Pattern: Tenant Scope Everywhere

**Problem:** One shared database holds many customers.
**Real example:** [schema.prisma](../server/prisma/schema.prisma), [index.ts](../server/src/index.ts).
**Failure modes:** global admin list endpoints, unique constraints without tenant, background jobs missing tenant filters.

### Pattern: Soft Delete With Product Semantics

**Problem:** Users expect recoverable deletes.
**Real example:** `deletedAt` fields in [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** deleted records still visible in search or blocking unique constraints forever.

### Pattern: Audit Diff

**Problem:** Admins need to know what changed.
**Real example:** `AuditEvent.diff` in [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** vague logs like “updated deal” with no before/after.

## Code Reading Gym

Annotation drills:

1. Annotate [index.ts](../server/src/index.ts): where tenant scope enters request handling.
2. Annotate [schema.prisma](../server/prisma/schema.prisma): every model that must include `tenantId`.
3. Annotate the soft-delete route in [index.ts](../server/src/index.ts): what still needs restore and purge.
4. Annotate [App.tsx](../client/src/App.tsx): where tenant context should appear in a real UI.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
const deals = await prisma.deal.findMany();
```

Better shape: every customer-owned query includes tenant scope and visibility filters.

## Quality Engineering

Testing recipes:

- User from tenant A cannot read tenant B deals.
- Tenant-scoped unique constraints allow same contact email in two tenants.
- Soft-deleted deals disappear from normal lists.
- Stage change writes an audit event with previous and next values.
- Restore flow handles uniqueness conflicts.

Debug scenarios:

1. Customer sees another tenant's data: inspect missing `tenantId` filters.
2. Contact cannot be created after delete: inspect unique index and soft-delete strategy.
3. Pipeline totals wrong: inspect deleted deals and stage filters.

Security checklist:

- Do not trust tenant ID from an arbitrary header in production.
- Derive tenant membership from authenticated session.
- Scope every query, mutation, audit record, and background job.
- Add tests around tenant boundaries.

## Contribution Practice

Good first tickets:

1. Add contacts CRUD.
2. Add company detail page.
3. Add deal restore endpoint.
4. Add tenant switcher UI.

Mid-level tickets:

1. Add tenant-scoped search.
2. Add membership roles and permission middleware.
3. Add audit log filters.
4. Add import contacts from CSV.

Senior projects:

1. Design tenant isolation test helpers.
2. Design soft-delete purge policy.
3. Design enterprise tenant-level data export.

## Interview Prep From This App

System design: Design Salesforce-lite. Junior: contacts and deals. Mid-level: tenant isolation, audit, ownership, soft deletes. Senior: data residency, exports, billing limits, compliance.

Code review: Block queries against customer-owned tables that do not include tenant scope.

Behavioral: Use tenant isolation as an example of preventing severe customer trust issues through engineering discipline.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Tenant from header | [index.ts](../server/src/index.ts) | Spoofed tenant access | High | Derive tenant from auth/session |
| In-memory audit | [index.ts](../server/src/index.ts) | Logs lost on restart | High | Persist audit table |
| Soft-delete strategy incomplete | [schema.prisma](../server/prisma/schema.prisma) | Restore/unique bugs | Medium | Add restore/purge design |

## Verification Notes

Created on 2026-07-05. Commands were limited to filesystem writes/reads; no database, builds, tests, or auth provider were run.
