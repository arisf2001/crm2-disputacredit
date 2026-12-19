import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { deleteStoredFile } from "@/lib/storage";
import { logAudit } from "@/lib/audit";

const VALID_OUTCOMES = new Set([
  "VERIFIED",
  "MODIFIED",
  "DELETED",
  "NO_CHANGE",
  "INSUFFICIENT_INFO",
  "INCOMPLETE",
  "PENDING_REVIEW",
]);

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "responses")) {
    return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const existing = await prisma.bureauResponse.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.bureau === "string") data.bureau = body.bureau.toUpperCase();
  if (typeof body.outcome === "string" && VALID_OUTCOMES.has(body.outcome.toUpperCase())) {
    data.outcome = body.outcome.toUpperCase();
  }
  if (typeof body.needsHumanReview === "boolean") {
    data.needsHumanReview = body.needsHumanReview;
  }
  if (typeof body.notes === "string") data.notes = body.notes;
  if (body.letterId !== undefined) data.letterId = body.letterId || null;

  const updated = await prisma.bureauResponse.update({
    where: { id },
    data,
    include: {
      letter: { select: { id: true, title: true, bureau: true, round: true, mailedAt: true } },
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: updated.clientId,
    action: "RESPONSE_REVIEWED",
    entityType: "BureauResponse",
    entityId: updated.id,
    summary: `Respuesta clasificada como ${updated.outcome} (${updated.bureau})`,
  });

  return NextResponse.json({ response: updated });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "responses")) {
    return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const existing = await prisma.bureauResponse.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  await deleteStoredFile(existing.filePath);
  await prisma.bureauResponse.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
