import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile } from "@/lib/storage";
import { sendLetterViaLetterStream, sendTrackingEmail } from "@/lib/postal";
import { hasPermission } from "@/lib/permissions";
import { logAudit, createNotification, ensureTask } from "@/lib/audit";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  if (action === "APPROVE" || action === "REJECT" || action === "APPROVE_ALL_CLIENT") {
    if (!hasPermission(auth.employee, "approve_disputes")) {
      return NextResponse.json(
        { error: "Tu rol no tiene permiso para aprobar o rechazar cartas de disputa." },
        { status: 403 }
      );
    }
  }

  if (action === "APPROVE_ALL_CLIENT" && id.startsWith("ALL_CLIENT_")) {
    const clientId = id.replace("ALL_CLIENT_", "");
    await prisma.disputeLetter.updateMany({
      where: { clientId, approvalStatus: "DRAFT" },
      data: {
        approvalStatus: "APPROVED",
        approvedById: auth.employee.id,
        approvedAt: new Date(),
      },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId,
      action: "LETTERS_APPROVED",
      entityType: "DisputeLetter",
      summary: "Cartas de la ronda aprobadas para envío",
    });
    return NextResponse.json({ ok: true });
  }

  const letter = await prisma.disputeLetter.findUnique({ where: { id } });
  if (!letter) return NextResponse.json({ error: "Carta no encontrada" }, { status: 404 });

  if (action === "APPROVE") {
    const updated = await prisma.disputeLetter.update({
      where: { id },
      data: {
        approvalStatus: "APPROVED",
        approvedById: auth.employee.id,
        approvedAt: new Date(),
      },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: letter.clientId,
      action: "LETTER_APPROVED",
      entityType: "DisputeLetter",
      entityId: id,
      summary: `Carta aprobada: ${letter.title}`,
    });
    return NextResponse.json({ letter: updated });
  }

  if (action === "REJECT") {
    const updated = await prisma.disputeLetter.update({
      where: { id },
      data: { approvalStatus: "REJECTED" },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: letter.clientId,
      action: "LETTER_REJECTED",
      entityType: "DisputeLetter",
      entityId: id,
      summary: `Carta rechazada: ${letter.title}`,
    });
    return NextResponse.json({ letter: updated });
  }

  if (action === "MARK_DELIVERED") {
    const updated = await prisma.disputeLetter.update({
      where: { id },
      data: { deliveredAt: new Date() },
    });
    await createNotification({
      eventType: "DELIVERY_CONFIRMED",
      title: `Entrega confirmada: ${letter.title}`,
      body: `Tracking: ${letter.trackingNumber || "N/A"}`,
      entityType: "DisputeLetter",
      entityId: id,
    });
    return NextResponse.json({ letter: updated });
  }

  return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const letter = await prisma.disputeLetter.findUnique({
    where: { id },
    include: { client: true },
  });
  if (!letter || !letter.pdfPath) {
    return NextResponse.json({ error: "Carta o PDF no encontrado" }, { status: 404 });
  }
  if (letter.approvalStatus !== "APPROVED") {
    return NextResponse.json(
      { error: "Debes aprobar la carta antes de enviarla por correo postal." },
      { status: 400 }
    );
  }

  const config = await prisma.agencyConfig.findUnique({ where: { id: "default" } });
  const res = await sendLetterViaLetterStream({
    apiId: config?.letterstreamApiId,
    apiKey: config?.letterstreamApiKey,
    pdfRelPath: letter.pdfPath,
    title: letter.title,
    senderName: letter.client.fullName,
    senderAddress: letter.client.address || "123 Main St",
    senderCity: letter.client.city || "Miami",
    senderState: letter.client.state || "FL",
    senderZip: letter.client.zip || "33101",
    recipientName: letter.recipientName,
    recipientAddress: letter.recipientAddress || "",
  });

  if (!res.ok) {
    await prisma.disputeLetter.update({
      where: { id },
      data: { mailStatus: "FAILED", mailProvider: res.provider },
    });
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  const updated = await prisma.disputeLetter.update({
    where: { id },
    data: {
      mailStatus: "SENT",
      mailProvider: res.provider,
      trackingNumber: res.trackingNumber,
      mailCost: config?.mailCostPerLetter ?? 1.8,
      mailedAt: new Date(),
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: letter.clientId,
    action: "LETTER_MAILED",
    entityType: "DisputeLetter",
    entityId: id,
    summary: `Carta enviada vía ${res.provider}: ${letter.title} (${res.trackingNumber || "sin tracking"})`,
  });

  await createNotification({
    recipientId: letter.client.assignedToId,
    eventType: "LETTER_SENT",
    title: `Carta enviada: ${letter.client.fullName}`,
    body: `${letter.title} · Tracking: ${res.trackingNumber || "N/A"}`,
    entityType: "DisputeLetter",
    entityId: id,
  });

  const due = new Date();
  due.setDate(due.getDate() + 30);
  await ensureTask({
    dedupeKey: `postal-followup:${letter.clientId}:r${letter.round}`,
    clientId: letter.clientId,
    assigneeId: letter.client.assignedToId || auth.employee.id,
    type: "POSTAL_FOLLOWUP",
    title: `Seguimiento postal Ronda ${letter.round} — ${letter.client.fullName}`,
    description: "Recordatorio operativo a 30 días para revisar entrega y respuestas de los burós.",
    dueDate: due,
  });

  if (auth.employee.email && auth.employee.email.includes("@")) {
    await sendTrackingEmail({
      smtpHost: config?.smtpHost,
      smtpPort: config?.smtpPort,
      smtpUser: config?.smtpUser,
      smtpPass: config?.smtpPass,
      smtpFrom: config?.smtpFrom,
      to: auth.employee.email,
      subject: `Carta enviada: ${letter.title} · Tracking ${res.trackingNumber}`,
      html: `<p>Se envió por correo postal la carta <strong>${letter.title}</strong> de <strong>${letter.client.fullName}</strong>.</p><p><strong>Destinatario:</strong> ${letter.recipientName}<br/><strong>Tracking:</strong> ${res.trackingNumber}</p>`,
    });
  }

  return NextResponse.json({ letter: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  if (id.startsWith("ALL_CLIENT_")) {
    const clientId = id.replace("ALL_CLIENT_", "");
    const letters = await prisma.disputeLetter.findMany({ where: { clientId } });
    for (const l of letters) await deleteStoredFile(l.pdfPath);
    await prisma.disputeLetter.deleteMany({ where: { clientId } });
    return NextResponse.json({ ok: true });
  }

  const letter = await prisma.disputeLetter.findUnique({ where: { id } });
  if (letter) {
    await deleteStoredFile(letter.pdfPath);
    await prisma.disputeLetter.delete({ where: { id } });
  }
  return NextResponse.json({ ok: true });
}
