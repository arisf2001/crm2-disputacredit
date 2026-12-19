import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const now = new Date();
  const sessions = await prisma.userSession.findMany({
    where: {
      employeeId: auth.employee.id,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { lastActivityAt: "desc" },
    select: {
      id: true,
      deviceLabel: true,
      ipAddress: true,
      lastActivityAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    currentSessionId: auth.session.id,
    sessions,
  });
}

export async function DELETE(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Falta id de sesión" }, { status: 400 });
  }

  await prisma.userSession.updateMany({
    where: { id, employeeId: auth.employee.id },
    data: { revokedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
