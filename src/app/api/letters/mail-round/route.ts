import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendLetterViaLetterStream, sendTrackingEmail } from "@/lib/postal";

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
        where: { mailStatus: { in: ["NOT_SENT", "FAILED"] } },
      },
    },
  });
  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  }
  if (client.letters.length === 0) {
    return NextResponse.json(
      { error: "No hay cartas pendientes por enviar." },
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

  if (sentCount > 0 && auth.employee.email) {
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
