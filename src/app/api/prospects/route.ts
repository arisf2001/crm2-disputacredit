import { NextResponse } from "next/server";
import crypto from "crypto";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit, createNotification } from "@/lib/audit";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [prospects, analysesThisMonth] = await Promise.all([
    prisma.prospect.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        assignedTo: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        reports: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    prisma.creditReport.count({
      where: {
        prospectId: { not: null },
        createdAt: { gte: monthStart },
      },
    }),
  ]);

  return NextResponse.json({ prospects, analysesThisMonth });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const fullName = String(body.fullName || "").trim();
  if (!fullName) {
    return NextResponse.json(
      { error: "El nombre del prospecto es obligatorio." },
      { status: 400 }
    );
  }

  const expires = new Date();
  expires.setDate(expires.getDate() + 14);
  const prospect = await prisma.prospect.create({
    data: {
      fullName,
      email: body.email ? String(body.email).trim() : null,
      phone: body.phone ? String(body.phone).trim() : null,
      status: String(body.status || "NUEVO").toUpperCase(),
      source: body.source ? String(body.source).trim() : null,
      assignedToId: body.assignedToId || auth.employee.id,
      createdById: auth.employee.id,
      quotedAmount: body.quotedAmount ? Number(body.quotedAmount) : null,
      notes: body.notes ? String(body.notes).trim() : null,
      contractToken: crypto.randomBytes(16).toString("hex"),
      contractExpiresAt: expires,
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    action: "PROSPECT_CREATED",
    entityType: "Prospect",
    entityId: prospect.id,
    summary: `Prospecto creado: ${prospect.fullName}${prospect.source ? ` (${prospect.source})` : ""}`,
  });
  await createNotification({
    recipientId: prospect.assignedToId,
    eventType: "NEW_PROSPECT",
    title: `Nuevo prospecto: ${prospect.fullName}`,
    body: prospect.source ? `Fuente: ${prospect.source}` : undefined,
    entityType: "Prospect",
    entityId: prospect.id,
  });

  return NextResponse.json({ prospect }, { status: 201 });
}
