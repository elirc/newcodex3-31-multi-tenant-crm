# 31. Multi-Tenant CRM

A JS/React/TypeScript/Node learning app about SaaS tenant isolation: one API serves many customer organizations (tenants), every deal carries a `tenantId`, reads and writes are scoped to the caller's tenant, deletes are soft, and changes are recorded as audit events.

## What is actually in the code

- **An Express API in one file**, [server/src/index.ts](server/src/index.ts) (57 lines), with **in-memory** deals and audit events: list, create, change stage, and soft-delete deals, plus an audit list. A middleware takes the tenant from an `x-tenant-id` header (default `tenant-acme`).
- **A Prisma schema** ([server/prisma/schema.prisma](server/prisma/schema.prisma)) for tenants, members, companies, contacts, deals, and audit events with per-tenant unique constraints and `deletedAt` columns. The running code does not use it: there is no Prisma client in `index.ts`.
- **A "seed" file** ([server/prisma/seed.ts](server/prisma/seed.ts)) that only exports a constant; running it writes nothing.
- **A pipeline UI mock** with three hard-coded deals and a static "Scoped query guard active" label: [client/src/App.tsx](client/src/App.tsx).

Not present despite earlier descriptions: contact, company, note, or task endpoints, restore or purge for soft-deleted records, and any use of the `Member` model.

## Before you run anything

This repo is a standalone copy of `apps/31-multi-tenant-crm` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Unlike its siblings, `index.ts` imports nothing from `@learning/shared`, but [server/package.json](server/package.json) still lists it as a dependency, and both `tsconfig.json` files extend `../../../tsconfig.base.json`; those only resolve inside the monorepo. Reading the code against that strict base config, `req.tenantId` and `req.user` have no type declarations here, so `npm run typecheck` is expected to fail (not run). There are no tests.

## Where to go next

[docs/upskill.md](docs/upskill.md) traces every route, teaches tenant isolation (application filters, composite keys, row-level security), soft deletes, and audit design from this code and its schema, lists verified findings (including an audit endpoint that returns every tenant's events), and gives an exercise ladder whose Checks run with `grep` or `node --test`. The .NET twin is [elirc/newcodex3-31-multi-tenant-crm-net](https://github.com/elirc/newcodex3-31-multi-tenant-crm-net).
