import { NextResponse } from "next/server";
import { extractText } from "unpdf";
import { prisma } from "@/lib/prisma";
import { getCurrentAuth } from "@/lib/auth";
import { saveUploadedFile } from "@/lib/storage";
import { hasPermission } from "@/lib/permissions";
import { logAudit, createNotification, ensureTask } from "@/lib/audit";

function classifyResponseText(text: string): {
  bureau: string;
  outcome: string;
  confidence: number;
} {
  const lower = text.toLowerCase();
  let bureau = "UNKNOWN";
  if (lower.includes("equifax")) bureau = "EQUIFAX";
  else if (lower.includes("experian")) bureau = "EXPERIAN";
  else if (lower.includes("transunion")) bureau = "TRANSUNION";

  let outcome = "PENDING_REVIEW";
  let confidence = text.trim().length > 120 ? 0.72 : 0.35;
  if (/\bdeleted\b|\bremoved\b|eliminad/i.test(text)) {
    outcome = "DELETED";
    confidence = Math.max(confidence, 0.82);
  } else if (/\bmodified\b|\bupdated\b|modificad/i.test(text)) {
    outcome = "MODIFIED";
    confidence = Math.max(confidence, 0.78);
  } else if (/\bverified\b|verificad|remains\s+on/i.test(text)) {
    outcome = "VERIFIED";
    confidence = Math.max(confidence, 0.78);
  } else if (/insufficient|unable\s+to\s+verify|not\s+enough\s+information/i.test(text)) {
    outcome = "INSUFFICIENT_INFO";
    confidence = Math.max(confidence, 0.75);
  } else if (/no\s+change|sin\s+cambios/i.test(text)) {
    outcome = "NO_CHANGE";
  }

  return { bureau, outcome, confidence };
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "responses")) {
    return NextResponse.json({ error: "Sin permiso para ver respuestas de burós" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const responses = await prisma.bureauResponse.findMany({
    where: { clientId: id },
    include: {
      letter: { select: { id: true, title: true, bureau: true, round: true, mailedAt: true } },
    },
    orderBy: { receivedAt: "desc" },
  });
  return NextResponse.json({ responses });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "responses")) {
    return NextResponse.json({ error: "Sin permiso para subir respuestas" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Archivo requerido (PDF, JPG o PNG)" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const saved = await saveUploadedFile("bureau-responses", file.name, buf);
  const mime = file.type || "application/octet-stream";

  let ocrText = "";
  let ocrConfidence = 0.2;
  let detectedBureau = String(form.get("bureau") || "").toUpperCase() || "UNKNOWN";
  let detectedOutcome = String(form.get("outcome") || "").toUpperCase() || "PENDING_REVIEW";

  if (mime.includes("pdf") || file.name.toLowerCase().endsWith(".pdf")) {
    try {
      const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
      ocrText = Array.isArray(text) ? text.join("\n") : String(text || "");
      const cls = classifyResponseText(ocrText);
      ocrConfidence = cls.confidence;
      if (detectedBureau === "UNKNOWN") detectedBureau = cls.bureau;
      if (detectedOutcome === "PENDING_REVIEW") detectedOutcome = cls.outcome;
    } catch {
      ocrConfidence = 0.15;
    }
  } else {
    // Imagen/escaneo: conservamos imagen original y marcamos para revisión humana
    ocrConfidence = 0.25;
  }

  const letterId = String(form.get("letterId") || "").trim() || null;
  const round = parseInt(String(form.get("round") || client.currentRound), 10) || client.currentRound;
  const notes = String(form.get("notes") || "").trim() || null;
  // El OCR nunca es prueba definitiva: si la confianza < 0.85 se exige revisión humana
  const needsHumanReview = ocrConfidence < 0.85;

  const created = await prisma.bureauResponse.create({
    data: {
      clientId: client.id,
      letterId,
      round,
      bureau: detectedBureau,
      fileName: file.name,
      mimeType: mime,
      fileSize: buf.length,
      filePath: saved.relPath,
      ocrText: ocrText ? ocrText.slice(0, 50000) : null,
      ocrConfidence,
      needsHumanReview,
      outcome: detectedOutcome,
      notes,
    },
    include: {
      letter: { select: { id: true, title: true, bureau: true, round: true, mailedAt: true } },
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: client.id,
    action: "RESPONSE_UPLOADED",
    entityType: "BureauResponse",
    entityId: created.id,
    summary: `Respuesta de buró subida (${created.bureau}, ${created.outcome}) para ${client.fullName}`,
  });

  await createNotification({
    recipientId: client.assignedToId,
    eventType: "RESPONSE_RECEIVED",
    title: `Respuesta recibida: ${client.fullName}`,
    body: `Buró: ${created.bureau} · Resultado preliminar: ${created.outcome}${needsHumanReview ? " (requiere revisión humana)" : ""}`,
    entityType: "BureauResponse",
    entityId: created.id,
  });

  const due = new Date();
  due.setDate(due.getDate() + 2);
  await ensureTask({
    dedupeKey: `response-review:${created.id}`,
    clientId: client.id,
    assigneeId: client.assignedToId || auth.employee.id,
    type: "RESPONSE_REVIEW",
    title: `Revisar respuesta de ${created.bureau} — ${client.fullName}`,
    description: `Archivo: ${created.fileName}. Confirmar resultado real frente a evidencia documental.`,
    dueDate: due,
  });

  return NextResponse.json({ response: created }, { status: 201 });
}
