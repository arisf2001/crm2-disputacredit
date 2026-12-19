import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  if (body.selected !== undefined) data.selected = Boolean(body.selected);
  if (body.isDisputable !== undefined) data.isDisputable = Boolean(body.isDisputable);
  if (body.templateType !== undefined) data.templateType = String(body.templateType);
  if (body.reason !== undefined) data.reason = String(body.reason);
  if (body.instruction !== undefined) data.instruction = String(body.instruction);
  if (body.dofd !== undefined) data.dofd = body.dofd ? String(body.dofd) : null;
  if (body.dla !== undefined) data.dla = body.dla ? String(body.dla) : null;
  if (body.lastPaymentDate !== undefined) data.lastPaymentDate = body.lastPaymentDate ? String(body.lastPaymentDate) : null;
  if (body.complianceNotes !== undefined) data.complianceNotes = body.complianceNotes ? String(body.complianceNotes) : null;

  if (body.approvalStatus !== undefined) {
    if (!hasPermission(auth.employee, "approve_disputes")) {
      return NextResponse.json(
        { error: "Sin permiso para aprobar/rechazar partidas" },
        { status: 403 }
      );
    }
    const st = String(body.approvalStatus).toUpperCase();
    if (["PENDING", "APPROVED", "REJECTED"].includes(st)) {
      data.approvalStatus = st;
      if (st === "APPROVED") {
        data.approvedById = auth.employee.id;
        data.approvedAt = new Date();
      }
    }
  }

  const item = await prisma.negativeItem.update({ where: { id }, data });
  if (body.approvalStatus) {
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: item.clientId,
      action: `ITEM_${item.approvalStatus}`,
      entityType: "NegativeItem",
      entityId: item.id,
      summary: `Partida ${item.creditorName} (${item.bureau}) → ${item.approvalStatus}`,
    });
  }
  return NextResponse.json({ item });
}
