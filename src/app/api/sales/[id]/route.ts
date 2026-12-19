import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: { installments: { orderBy: { dueDate: "asc" } } },
  });
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });

  if (body.action === "RECORD_PAYMENT") {
    const amount = Number(body.amount || 0);
    if (amount <= 0) {
      return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
    }
    const newPaid = Math.min(sale.totalAmount, sale.paidAmount + amount);
    const newStatus = newPaid >= sale.totalAmount ? "PAID" : "ACTIVE";

    // Mark pending installments paid up to amount
    let rem = amount;
    for (const inst of sale.installments) {
      if (inst.status === "PAID" || rem <= 0) continue;
      if (rem >= inst.amount - 0.01) {
        await prisma.installment.update({
          where: { id: inst.id },
          data: { status: "PAID", paidAt: new Date(), paymentMethod: body.paymentMethod || "Manual" },
        });
        rem -= inst.amount;
      } else {
        break;
      }
    }

    const updated = await prisma.sale.update({
      where: { id },
      data: { paidAmount: newPaid, status: newStatus },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: sale.clientId,
      action: "PAYMENT_RECORDED",
      entityType: "Sale",
      entityId: id,
      summary: `Pago registrado de $${amount.toFixed(2)}`,
    });
    return NextResponse.json({ sale: updated });
  }

  if (body.action === "SETTLE_COMMISSION") {
    const newStatus = body.commissionStatus === "PENDING" ? "PENDING" : "PAID";
    const updated = await prisma.sale.update({
      where: { id },
      data: {
        commissionStatus: newStatus,
        commissionPaidAt: newStatus === "PAID" ? new Date() : null,
        commissionNotes: body.commissionNotes !== undefined ? String(body.commissionNotes) : sale.commissionNotes,
      },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      clientId: sale.clientId,
      action: "COMMISSION_UPDATED",
      entityType: "Sale",
      entityId: id,
      summary: `Comisión marcada como ${newStatus}`,
    });
    return NextResponse.json({ sale: updated });
  }

  const updated = await prisma.sale.update({
    where: { id },
    data: {
      status: body.status ? String(body.status).toUpperCase() : sale.status,
      notes: body.notes !== undefined ? String(body.notes) : sale.notes,
    },
  });
  return NextResponse.json({ sale: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  await prisma.sale.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
