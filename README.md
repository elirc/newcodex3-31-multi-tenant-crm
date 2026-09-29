# 31. Multi-Tenant CRM

JS/React/TypeScript/Node learning app for a SaaS CRM with tenant-isolated organizations, contacts, companies, deals, notes, tasks, soft deletes, and audit events.

## What is inside

- Express API scaffold with tenant scoping middleware and CRUD-style routes.
- Prisma schema showing tenant isolation and ownership boundaries.
- React dashboard for pipeline, contacts, and tenant context.
- Docs focused on multi-tenancy, soft deletes, audit trails, and scoped queries.

## Production skills

- Every query must include `tenantId`.
- Unique constraints should usually include tenant scope.
- Soft deletes need restore, purge, and visibility rules.
- Audit events should record who changed what, inside which tenant.
