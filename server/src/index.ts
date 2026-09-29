import cors from "cors";
import express from "express";
import helmet from "helmet";
import { z } from "zod";

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());

type Deal = { id: string; tenantId: string; title: string; amountCents: number; stage: string; ownerUserId: string; deletedAt?: string };
const deals: Deal[] = [
  { id: "deal-1", tenantId: "tenant-acme", title: "Northwind rollout", amountCents: 8400000, stage: "QUALIFIED", ownerUserId: "user-1" },
  { id: "deal-2", tenantId: "tenant-acme", title: "Contoso expansion", amountCents: 3100000, stage: "PROPOSAL", ownerUserId: "user-2" }
];
const auditEvents: unknown[] = [];

app.use((req, _res, next) => {
  req.tenantId = req.header("x-tenant-id") ?? "tenant-acme";
  req.user = { id: req.header("x-user-id") ?? "user-1", email: "ops@example.com", roles: ["admin"] };
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "multi-tenant-crm" }));

app.get("/api/deals", (req, res) => {
  res.json(deals.filter((deal) => deal.tenantId === req.tenantId && !deal.deletedAt));
});

app.post("/api/deals", (req, res) => {
  const input = z.object({ title: z.string().min(3), amountCents: z.number().int().positive(), ownerUserId: z.string() }).parse(req.body);
  const deal = { id: `deal-${deals.length + 1}`, tenantId: req.tenantId, stage: "LEAD", ...input };
  deals.push(deal);
  auditEvents.push({ tenantId: req.tenantId, actorId: req.user.id, action: "deal.created", entityId: deal.id, diff: deal });
  res.status(201).json(deal);
});

app.patch("/api/deals/:dealId/stage", (req, res) => {
  const input = z.object({ stage: z.enum(["LEAD", "QUALIFIED", "PROPOSAL", "WON", "LOST"]) }).parse(req.body);
  const deal = deals.find((item) => item.id === req.params.dealId && item.tenantId === req.tenantId);
  if (!deal) return res.sendStatus(404);
  const previous = deal.stage;
  deal.stage = input.stage;
  auditEvents.push({ tenantId: req.tenantId, actorId: req.user.id, action: "deal.stage_changed", entityId: deal.id, diff: { previous, next: input.stage } });
  res.json(deal);
});

app.delete("/api/deals/:dealId", (req, res) => {
  const deal = deals.find((item) => item.id === req.params.dealId && item.tenantId === req.tenantId);
  if (!deal) return res.sendStatus(404);
  deal.deletedAt = new Date().toISOString();
  res.status(204).send();
});

app.get("/api/audit", (req, res) => res.json(auditEvents));

app.listen(process.env.PORT ?? 4031, () => console.log("Multi-tenant CRM API listening"));
