import { prisma } from "./prisma";

export async function logAudit(opts: {
  actorId?: string | null;
  actorName?: string | null;
  clientId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: opts.actorId || null,
        actorName: opts.actorName || null,
        clientId: opts.clientId || null,
        action: opts.action,
        entityType: opts.entityType,
        entityId: opts.entityId || null,
        summary: opts.summary.slice(0, 240),
        metadataJson: opts.metadata ? JSON.stringify(opts.metadata) : null,
      },
    });
  } catch {
    // audit logging must never crash primary business flow
  }
}

export async function createNotification(opts: {
  recipientId?: string | null;
  eventType: string;
  title: string;
  body?: string;
  entityType?: string;
  entityId?: string;
}) {
  try {
    await prisma.notification.create({
      data: {
        recipientId: opts.recipientId || null,
        eventType: opts.eventType,
        title: opts.title.slice(0, 180),
        body: opts.body || null,
        entityType: opts.entityType || null,
        entityId: opts.entityId || null,
      },
    });
  } catch {
    // non-fatal
  }
}

export async function ensureTask(opts: {
  dedupeKey: string;
  clientId?: string | null;
  assigneeId?: string | null;
  type: string;
  title: string;
  description?: string;
  dueDate: Date;
}) {
  try {
    const existing = await prisma.task.findUnique({
      where: { dedupeKey: opts.dedupeKey },
    });
    if (existing) return existing;
    return await prisma.task.create({
      data: {
        dedupeKey: opts.dedupeKey,
        clientId: opts.clientId || null,
        assigneeId: opts.assigneeId || null,
        type: opts.type,
        title: opts.title.slice(0, 180),
        description: opts.description || null,
        dueDate: opts.dueDate,
        status: "OPEN",
        historyJson: JSON.stringify([
          { at: new Date().toISOString(), event: "CREATED", note: opts.title },
        ]),
      },
    });
  } catch {
    return null;
  }
}
