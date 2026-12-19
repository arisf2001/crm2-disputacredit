import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile } from "@/lib/storage";
import { sendLetterViaLetterStream, sendTrackingEmail } from "@/lib/postal";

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

  if (auth.employee.email) {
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
