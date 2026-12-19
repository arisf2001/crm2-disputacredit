import { NextResponse } from "next/server";
import { getCurrentAuth, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "employees")) {
    return NextResponse.json({ error: "Sin permiso para administrar empleados" }, { status: 403 });
  }
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.role !== undefined) data.role = String(body.role).toUpperCase();
  if (body.status !== undefined) data.status = String(body.status).toUpperCase();
  if (body.permissionsJson !== undefined) {
    data.permissionsJson =
      typeof body.permissionsJson === "string"
        ? body.permissionsJson
        : JSON.stringify(body.permissionsJson || {});
  }
  if (body.commissionType !== undefined)
    data.commissionType = String(body.commissionType).toUpperCase();
  if (body.commissionValue !== undefined)
    data.commissionValue = Number(body.commissionValue) || 0;
  if (body.password && String(body.password).trim().length >= 6) {
    data.passwordHash = await hashPassword(String(body.password).trim());
  }

  const employee = await prisma.employee.update({
    where: { id },
    data,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      permissionsJson: true,
      commissionType: true,
      commissionValue: true,
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    action: "EMPLOYEE_UPDATED",
    entityType: "Employee",
    entityId: id,
    summary: `Empleado actualizado: ${employee.name} (${employee.role}, ${employee.status})`,
  });

  return NextResponse.json({ employee });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  if (id === auth.employee.id) {
    return NextResponse.json(
      { error: "No puedes eliminar tu propio usuario." },
      { status: 400 }
    );
  }
  await prisma.employee.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
