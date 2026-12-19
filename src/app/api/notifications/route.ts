import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const [clients, events] = await Promise.all([
    prisma.client.findMany({
      where: {
        nextRoundDueAt: { not: null },
        status: { not: "CANCELLED" },
      },
      orderBy: { nextRoundDueAt: "asc" },
      include: {
        assignedTo: { select: { id: true, name: true } },
      },
    }),
    prisma.notification.findMany({
      where: {
        OR: [{ recipientId: null }, { recipientId: auth.employee.id }],
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  const now = Date.now();
  const ready: Array<{
    id: string;
    fullName: string;
    currentRound: number;
    assignedName: string;
    daysPending: number;
    nextRoundDueAt: Date;
  }> = [];
  const upcoming: Array<{
    id: string;
    fullName: string;
    currentRound: number;
    assignedName: string;
    daysRemaining: number;
    nextRoundDueAt: Date;
  }> = [];

  for (const c of clients) {
    if (!c.nextRoundDueAt) continue;
    if (q && !c.fullName.toLowerCase().includes(q)) continue;
    const diffDays = Math.ceil(
      (c.nextRoundDueAt.getTime() - now) / (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 0) {
      ready.push({
        id: c.id,
        fullName: c.fullName,
        currentRound: c.currentRound,
        assignedName: c.assignedTo?.name || "Sin asignar",
        daysPending: Math.max(1, Math.abs(diffDays)),
        nextRoundDueAt: c.nextRoundDueAt,
      });
    } else {
      upcoming.push({
        id: c.id,
        fullName: c.fullName,
        currentRound: c.currentRound,
        assignedName: c.assignedTo?.name || "Sin asignar",
        daysRemaining: diffDays,
        nextRoundDueAt: c.nextRoundDueAt,
      });
    }
  }

  const unreadCount = events.filter((e) => !e.readAt).length;
  return NextResponse.json({ ready, upcoming, events, unreadCount });
}

export async function PATCH(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (body.markAllRead) {
    await prisma.notification.updateMany({
      where: {
        readAt: null,
        OR: [{ recipientId: null }, { recipientId: auth.employee.id }],
      },
      data: { readAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  }
  if (body.id) {
    await prisma.notification.update({
      where: { id: String(body.id) },
      data: { readAt: new Date() },
    });
  }
  return NextResponse.json({ ok: true });
}
