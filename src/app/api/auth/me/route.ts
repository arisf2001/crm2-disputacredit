import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const auth = await getCurrentAuth();
  if (!auth) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const [config, newClientsCount, readyNotifCount] = await Promise.all([
    prisma.agencyConfig.findUnique({ where: { id: "default" } }),
    prisma.client.count({ where: { isNewClient: true } }),
    prisma.client.count({
      where: {
        status: "WAITING_30_DAYS",
        nextRoundDueAt: { lte: new Date() },
      },
    }),
  ]);

  return NextResponse.json({
    authenticated: true,
    employee: {
      id: auth.employee.id,
      name: auth.employee.name,
      email: auth.employee.email,
      role: auth.employee.role,
    },
    sessionId: auth.session.id,
    agency: {
      agencyName: config?.agencyName || "DISPUTA CREDIT",
      brandSubtitle: config?.brandSubtitle || "SISTEMA DE REPARACIÓN DE CRÉDITO",
      logoPath: config?.logoPath || null,
      welcomeVideoUrl: config?.welcomeVideoUrl || null,
      mailCostPerLetter: config?.mailCostPerLetter ?? 1.8,
    },
    badges: {
      newClients: newClientsCount,
      notifications: readyNotifCount,
    },
  });
}
