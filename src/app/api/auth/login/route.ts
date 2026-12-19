import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, verifyPassword } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!email || !password) {
    return NextResponse.json(
      { error: "Ingresa tu correo y contraseña." },
      { status: 400 }
    );
  }

  const employee = await prisma.employee.findUnique({ where: { email } });
  if (!employee) {
    return NextResponse.json(
      { error: "Credenciales inválidas." },
      { status: 401 }
    );
  }
  if (employee.status !== "ACTIVE") {
    return NextResponse.json(
      { error: "Tu acceso está pendiente de activar o deshabilitado." },
      { status: 403 }
    );
  }

  const ok = await verifyPassword(password, employee.passwordHash);
  if (!ok) {
    return NextResponse.json(
      { error: "Credenciales inválidas." },
      { status: 401 }
    );
  }

  await createSession(employee.id);
  return NextResponse.json({
    ok: true,
    employee: {
      id: employee.id,
      name: employee.name,
      email: employee.email,
      role: employee.role,
    },
  });
}
