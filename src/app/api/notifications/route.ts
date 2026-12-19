import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const clients = await prisma.client.findMany({
    where: {
      nextRoundDueAt: { not: null },
      status: { not: "CANCELLED" },
    },
    orderBy: { nextRoundDueAt: "asc" },
    include: {
      assignedTo: { select: { id: true, name: true } },
    },
  });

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

  return NextResponse.json({ ready, upcoming });
}
