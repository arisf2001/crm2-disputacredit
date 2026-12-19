import { NextResponse } from "next/server";
import { getCurrentAuth, encryptText, decryptText } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile } from "@/lib/storage";
import { hasPermission, maskSsnForRole } from "@/lib/permissions";
import { logAudit, ensureTask } from "@/lib/audit";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const canSensitive = hasPermission(auth.employee, "sensitive_docs");
  const canDisputes = hasPermission(auth.employee, "disputes");

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      assignedTo: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true } },
      documents: { orderBy: { createdAt: "desc" } },
      reports: { orderBy: { createdAt: "desc" } },
      items: { orderBy: { createdAt: "asc" } },
      letters: { orderBy: { createdAt: "desc" } },
      responses: {
        orderBy: { receivedAt: "desc" },
        include: { letter: { select: { id: true, title: true, bureau: true, round: true } } },
      },
      tasks: {
        orderBy: { dueDate: "asc" },
        include: { assignee: { select: { id: true, name: true } } },
      },
      auditLogs: {
        orderBy: { createdAt: "desc" },
        take: 40,
      },
      sales: {
        orderBy: { saleDate: "desc" },
        include: { installments: { orderBy: { dueDate: "asc" } } },
      },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  }

  return NextResponse.json({
    client: {
      ...client,
      ssnLast4: maskSsnForRole(client.ssnLast4, auth.employee),
      documents: canSensitive ? client.documents : [],
      items: canDisputes ? client.items : [],
      monitoringPassword:
        canSensitive && client.monitoringPassEnc
          ? decryptText(client.monitoringPassEnc)
          : "",
      monitoringPassEnc: undefined,
    },
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  if (body.action === "MARK_RECEIVED") {
    const updated = await prisma.client.update({
      where: { id },
      data: { isNewClient: false, receivedAt: new Date(), onboardingStatus: "ONBOARDED" },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: id,
      action: "CLIENT_RECEIVED",
      entityType: "Client",
      entityId: id,
      summary: `Incorporación completada para ${updated.fullName}`,
    });
    return NextResponse.json({ client: updated });
  }

  if (body.action === "CANCEL_CLIENT") {
    const updated = await prisma.client.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: id,
      action: "CLIENT_CANCELLED",
      entityType: "Client",
      entityId: id,
      summary: `Cliente cancelado: ${updated.fullName}`,
    });
    return NextResponse.json({ client: updated });
  }

  if (body.action === "FINISH_ROUND") {
    const existing = await prisma.client.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }
    const now = new Date();
    const nextDue = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const updated = await prisma.client.update({
      where: { id },
      data: {
        status: "WAITING_30_DAYS",
        lastRoundFinishedAt: now,
        nextRoundDueAt: nextDue,
        currentRound: existing.currentRound + 1,
      },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: id,
      action: "ROUND_FINISHED",
      entityType: "Client",
      entityId: id,
      summary: `Ronda ${existing.currentRound} finalizada; seguimiento operativo a 30 días`,
    });
    await ensureTask({
      dedupeKey: `next-round:${id}:r${existing.currentRound + 1}`,
      clientId: id,
      assigneeId: existing.assignedToId || auth.employee.id,
      type: "NEXT_ROUND",
      title: `Iniciar Ronda ${existing.currentRound + 1} — ${existing.fullName}`,
      description: "Recordatorio operativo a 30 días para revisar respuestas y preparar siguiente ronda.",
      dueDate: nextDue,
    });
    return NextResponse.json({ client: updated });
  }

  if (body.action === "MARK_UPDATE_SENT") {
    const now = new Date();
    const nextDue = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const updated = await prisma.client.update({
      where: { id },
      data: {
        updateSentAt: now,
        nextRoundDueAt: nextDue,
        status: "READY_FOR_ROUND",
      },
    });
    return NextResponse.json({ client: updated });
  }

  const data: Record<string, unknown> = {};
  const textFields = [
    "fullName",
    "email",
    "phone",
    "address",
    "apartment",
    "city",
    "state",
    "zip",
    "dob",
    "monitoringPlatform",
    "monitoringEmail",
    "notes",
    "status",
    "onboardingStatus",
    "source",
  ];
  for (const f of textFields) {
    if (body[f] !== undefined) data[f] = String(body[f]).trim() || null;
  }
  if (body.ssnLast4 !== undefined) {
    data.ssnLast4 = String(body.ssnLast4).replace(/\D/g, "").slice(-4) || null;
  }
  if (body.assignedToId !== undefined) {
    data.assignedToId = body.assignedToId || null;
  }
  if (body.currentRound !== undefined) {
    data.currentRound = Math.max(1, parseInt(String(body.currentRound), 10) || 1);
  }
  if (body.monitoringPassword !== undefined && String(body.monitoringPassword).length > 0) {
    data.monitoringPassEnc = encryptText(String(body.monitoringPassword));
  }

  const updated = await prisma.client.update({ where: { id }, data });
  return NextResponse.json({ client: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const client = await prisma.client.findUnique({
    where: { id },
    include: { documents: true, reports: true, letters: true },
  });
  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  }

  for (const d of client.documents) await deleteStoredFile(d.filePath);
  for (const r of client.reports) await deleteStoredFile(r.filePath);
  for (const l of client.letters) await deleteStoredFile(l.pdfPath);

  await prisma.client.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
