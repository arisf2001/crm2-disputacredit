import { NextResponse } from "next/server";
import { getCurrentAuth, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const employees = await prisma.employee.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      commissionType: true,
      commissionValue: true,
      createdAt: true,
      _count: { select: { assignedClients: true, sales: true } },
    },
  });

  return NextResponse.json({ employees });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "").trim() || "Disputa2026!";
  const role = String(body.role || "DISPUTER").toUpperCase();
  const status = String(body.status || "ACTIVE").toUpperCase();

  if (!name || !email) {
    return NextResponse.json(
      { error: "Nombre y correo son obligatorios." },
      { status: 400 }
    );
  }

  const existing = await prisma.employee.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "Ya existe un empleado con ese correo." },
      { status: 409 }
    );
  }

  const employee = await prisma.employee.create({
    data: {
      name,
      email,
      passwordHash: await hashPassword(password),
      role,
      status,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      commissionType: true,
      commissionValue: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ employee }, { status: 201 });
}
