import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { addBusinessDays } from "@/lib/format";
import { ensureSeeded } from "@/lib/seed";
import { logAudit, createNotification, ensureTask } from "@/lib/audit";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  await ensureSeeded();
  const { token } = await context.params;
  const prospect = await prisma.prospect.findUnique({
    where: { contractToken: token },
  });
  if (!prospect) {
    return NextResponse.json({ error: "Enlace de contrato no válido." }, { status: 404 });
  }
  if (
    prospect.contractExpiresAt &&
    !prospect.contractSignedAt &&
    prospect.contractExpiresAt < new Date()
  ) {
    return NextResponse.json(
      { error: "Este enlace de contrato ha expirado. Solicita un enlace nuevo a tu asesor." },
      { status: 410 }
    );
  }

  const [agency, contract] = await Promise.all([
    prisma.agencyConfig.findUnique({ where: { id: "default" } }),
    prisma.contractTemplate.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const today = new Date().toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const rendered = (contract?.bodyText || "")
    .replaceAll("{{AGENCY_NAME}}", agency?.agencyName || "DISPUTA CREDIT")
    .replaceAll("{{CLIENT_NAME}}", prospect.fullName)
    .replaceAll("{{DATE}}", today);

  return NextResponse.json({
    prospect: {
      fullName: prospect.fullName,
      email: prospect.email,
      phone: prospect.phone,
      quotedAmount: prospect.quotedAmount,
      alreadySigned: Boolean(prospect.contractSignedAt),
    },
    agencyName: agency?.agencyName || "DISPUTA CREDIT",
    contractTitle: contract?.name || "Contrato de Servicios de Reparación de Crédito",
    contractText: rendered,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const prospect = await prisma.prospect.findUnique({
    where: { contractToken: token },
  });
  if (!prospect) {
    return NextResponse.json({ error: "Contrato no encontrado." }, { status: 404 });
  }
  if (
    prospect.contractExpiresAt &&
    !prospect.contractSignedAt &&
    prospect.contractExpiresAt < new Date()
  ) {
    return NextResponse.json(
      { error: "Este enlace de contrato ha expirado." },
      { status: 410 }
    );
  }

  const form = await req.formData();
  const signatureName = String(form.get("signatureName") || "").trim();
  const address = String(form.get("address") || "").trim();
  const apartment = String(form.get("apartment") || "").trim();
  const city = String(form.get("city") || "").trim();
  const state = String(form.get("state") || "").trim().toUpperCase();
  const zip = String(form.get("zip") || "").trim();
  const dob = String(form.get("dob") || "").trim();
  const ssnLast4 = String(form.get("ssnLast4") || "").replace(/\D/g, "").slice(-4);

  if (!signatureName) {
    return NextResponse.json(
      { error: "Escribe tu nombre completo para firmar el contrato." },
      { status: 400 }
    );
  }

  let clientId = prospect.convertedClientId;
  if (!clientId) {
    const client = await prisma.client.create({
      data: {
        fullName: prospect.fullName,
        email: prospect.email,
        phone: prospect.phone,
        address: address || null,
        apartment: apartment || null,
        city: city || null,
        state: state || null,
        zip: zip || null,
        dob: dob || null,
        ssnLast4: ssnLast4 || null,
        assignedToId: prospect.assignedToId,
        sellerId: prospect.createdById || prospect.assignedToId,
        isNewClient: true,
        cancellationDeadline: addBusinessDays(new Date(), 3),
        status: "WAITING_REPORT",
      },
    });
    clientId = client.id;

    // Move any pre-sales reports to the new client
    await prisma.creditReport.updateMany({
      where: { prospectId: prospect.id },
      data: { clientId: client.id },
    });

    if (prospect.quotedAmount && prospect.quotedAmount > 0) {
      await prisma.sale.create({
        data: {
          clientId: client.id,
          sellerId: prospect.createdById || prospect.assignedToId,
          totalAmount: prospect.quotedAmount,
          paidAmount: 0,
          status: "ACTIVE",
        },
      });
    }
  }

  const uploads: Array<[string, string]> = [
    ["idFront", "ID_FRONT"],
    ["ssnCard", "SSN_CARD"],
    ["proofOfAddress", "PROOF_OF_ADDRESS"],
  ];

  let uploadedCount = 0;
  for (const [field, docType] of uploads) {
    const f = form.get(field);
    if (f instanceof File && f.size > 0) {
      uploadedCount++;
      const buf = Buffer.from(await f.arrayBuffer());
      const saved = await saveUploadedFile("client-docs", f.name, buf);
      await prisma.clientDocument.create({
        data: {
          clientId,
          type: docType,
          fileName: f.name,
          mimeType: f.type || "application/octet-stream",
          fileSize: buf.length,
          filePath: saved.relPath,
        },
      });
    }
  }

  const signedAt = new Date();
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const ua = req.headers.get("user-agent") || "unknown";
  const activeContract = await prisma.contractTemplate.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });
  const contractVersion = activeContract?.version || "v1.0";
  const signatureHash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        prospectId: prospect.id,
        signatureName,
        signedAt: signedAt.toISOString(),
        ip,
        contractVersion,
        contractBodyHash: crypto
          .createHash("sha256")
          .update(activeContract?.bodyText || "")
          .digest("hex"),
      })
    )
    .digest("hex");

  const onboardingStatus = uploadedCount >= 2 ? "DOCS_COMPLETE" : "DOCS_PENDING";
  await prisma.client.update({
    where: { id: clientId },
    data: { onboardingStatus, source: prospect.source || undefined },
  });

  await prisma.prospect.update({
    where: { id: prospect.id },
    data: {
      status: "CLIENTE_FIRMADO",
      contractSignedAt: signedAt,
      contractVersion,
      signatureName,
      signatureHash,
      signatureIp: ip,
      signatureUserAgent: ua.slice(0, 400),
      convertedClientId: clientId,
    },
  });

  await logAudit({
    clientId,
    actorName: signatureName,
    action: "CONTRACT_SIGNED",
    entityType: "Prospect",
    entityId: prospect.id,
    summary: `Contrato ${contractVersion} firmado electrónicamente (SHA-256: ${signatureHash.slice(0, 12)}…)`,
  });
  await createNotification({
    recipientId: prospect.assignedToId,
    eventType: "CONTRACT_SIGNED",
    title: `Contrato firmado: ${prospect.fullName}`,
    body: `${uploadedCount} documento(s) anexados. Estado: ${onboardingStatus}.`,
    entityType: "Client",
    entityId: clientId,
  });
  const reviewDue = new Date();
  reviewDue.setDate(reviewDue.getDate() + 1);
  await ensureTask({
    dedupeKey: `docs-review:${clientId}`,
    clientId,
    assigneeId: prospect.assignedToId || null,
    type: "DOCS_REVIEW",
    title: `Verificar documentación inicial — ${prospect.fullName}`,
    description: `Contrato firmado (${contractVersion}). Verificar ID, SSN y comprobante.`,
    dueDate: reviewDue,
  });

  return NextResponse.json({ ok: true, clientId, signatureHash });
}
