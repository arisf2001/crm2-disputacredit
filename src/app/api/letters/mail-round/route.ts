import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendLetterViaLetterStream, sendTrackingEmail } from "@/lib/postal";
import { logAudit, createNotification, ensureTask } from "@/lib/audit";

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  if (!clientId) {
    return NextResponse.json({ error: "Falta clientId" }, { status: 400 });
  }

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      letters: {
        where: {
          approvalStatus: "APPROVED",
          mailStatus: { in: ["NOT_SENT", "FAILED"] },
        },
      },
    },
  });
  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  }
  if (client.letters.length === 0) {
    return NextResponse.json(
      { error: "No hay cartas APROBADAS pendientes por enviar. Aprueba las cartas antes de enviar la ronda." },
      { status: 400 }
    );
  }

  const config = await prisma.agencyConfig.findUnique({ where: { id: "default" } });
  let sentCount = 0;
  const errors: string[] = [];
  const trackings: string[] = [];

  for (const letter of client.letters) {
    if (!letter.pdfPath) continue;
    const res = await sendLetterViaLetterStream({
      apiId: config?.letterstreamApiId,
      apiKey: config?.letterstreamApiKey,
      pdfRelPath: letter.pdfPath,
      title: letter.title,
      senderName: client.fullName,
      senderAddress: client.address || "123 Main St",
      senderCity: client.city || "Miami",
      senderState: client.state || "FL",
      senderZip: client.zip || "33101",
      recipientName: letter.recipientName,
      recipientAddress: letter.recipientAddress || "",
    });
    if (res.ok) {
      sentCount++;
      if (res.trackingNumber) trackings.push(`${letter.title}: ${res.trackingNumber}`);
      await prisma.disputeLetter.update({
        where: { id: letter.id },
        data: {
          mailStatus: "SENT",
          mailProvider: res.provider,
          trackingNumber: res.trackingNumber,
          mailCost: config?.mailCostPerLetter ?? 1.8,
          mailedAt: new Date(),
        },
      });
    } else {
      errors.push(`${letter.title}: ${res.error}`);
    }
  }

  if (sentCount > 0) {
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: client.id,
      action: "ROUND_MAILED",
      entityType: "Client",
      entityId: client.id,
      summary: `Ronda ${client.currentRound} enviada (${sentCount} cartas)`,
    });
    await createNotification({
      recipientId: client.assignedToId,
      eventType: "LETTER_SENT",
      title: `Ronda ${client.currentRound} enviada: ${client.fullName}`,
      body: `${sentCount} carta(s) enviada(s) vía LetterStream.`,
      entityType: "Client",
      entityId: client.id,
    });
    const due = new Date();
    due.setDate(due.getDate() + 30);
    await ensureTask({
      dedupeKey: `postal-followup:${client.id}:r${client.currentRound}`,
      clientId: client.id,
      assigneeId: client.assignedToId || auth.employee.id,
      type: "POSTAL_FOLLOWUP",
      title: `Seguimiento postal Ronda ${client.currentRound} — ${client.fullName}`,
      description: "Recordatorio operativo a 30 días para revisar entrega y respuestas de los burós.",
      dueDate: due,
    });
  }

  if (sentCount > 0 && auth.employee.email && auth.employee.email.includes("@")) {
    await sendTrackingEmail({
      smtpHost: config?.smtpHost,
      smtpPort: config?.smtpPort,
      smtpUser: config?.smtpUser,
      smtpPass: config?.smtpPass,
      smtpFrom: config?.smtpFrom,
      to: auth.employee.email,
      subject: `Ronda ${client.currentRound} enviada (${sentCount} cartas) — ${client.fullName}`,
      html: `<p>Se enviaron <strong>${sentCount}</strong> cartas de <strong>${client.fullName}</strong>.</p><ul>${trackings.map((t) => `<li>${t}</li>`).join("")}</ul>`,
    });
  }

  return NextResponse.json({ sentCount, errors, trackings });
}
