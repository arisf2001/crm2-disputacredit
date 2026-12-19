import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addBusinessDays } from "@/lib/format";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  if (body.action === "CONVERT_TO_CLIENT") {
    const p = await prisma.prospect.findUnique({ where: { id } });
    if (!p) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

    const client = await prisma.client.create({
      data: {
        fullName: p.fullName,
        email: p.email,
        phone: p.phone,
        assignedToId: p.assignedToId || auth.employee.id,
        sellerId: p.createdById || auth.employee.id,
        isNewClient: true,
        cancellationDeadline: addBusinessDays(new Date(), 3),
        status: "WAITING_REPORT",
      },
    });

    await prisma.prospect.update({
      where: { id },
      data: { status: "CLIENTE_FIRMADO", convertedClientId: client.id },
    });

    if (p.quotedAmount && p.quotedAmount > 0) {
      await prisma.sale.create({
        data: {
          clientId: client.id,
          sellerId: p.createdById || auth.employee.id,
          totalAmount: p.quotedAmount,
          paidAmount: 0,
          status: "ACTIVE",
        },
      });
    }

    return NextResponse.json({ client });
  }

  const data: Record<string, unknown> = {};
  if (body.fullName !== undefined) data.fullName = String(body.fullName).trim();
  if (body.email !== undefined) data.email = String(body.email).trim() || null;
  if (body.phone !== undefined) data.phone = String(body.phone).trim() || null;
  if (body.status !== undefined) data.status = String(body.status).toUpperCase();
  if (body.quotedAmount !== undefined)
    data.quotedAmount = body.quotedAmount ? Number(body.quotedAmount) : null;
  if (body.notes !== undefined) data.notes = String(body.notes).trim() || null;

  const prospect = await prisma.prospect.update({ where: { id }, data });
  return NextResponse.json({ prospect });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  await prisma.prospect.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
