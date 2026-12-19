import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    clientsCount,
    employeesCount,
    prospectsCount,
    reportsThisMonth,
    prospectReportsThisMonth,
    allClients,
  ] = await Promise.all([
    prisma.client.count(),
    prisma.employee.count(),
    prisma.prospect.count(),
    prisma.creditReport.count({
      where: { createdAt: { gte: monthStart }, status: "ANALYZED" },
    }),
    prisma.creditReport.count({
      where: {
        createdAt: { gte: monthStart },
        prospectId: { not: null },
      },
    }),
    prisma.client.findMany({
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  // Build last 6 months chart of new clients added
  const monthlyChart: Array<{ key: string; label: string; count: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("es-ES", { month: "short" });
    monthlyChart.push({ key, label: label.charAt(0).toUpperCase() + label.slice(1), count: 0 });
  }
  const map = new Map(monthlyChart.map((m) => [m.key, m]));
  for (const c of allClients) {
    const k = `${c.createdAt.getFullYear()}-${String(c.createdAt.getMonth() + 1).padStart(2, "0")}`;
    const entry = map.get(k);
    if (entry) entry.count++;
  }

  // Vaelloo formula: ~1h saved per analyzed case
  const savedMinutes = reportsThisMonth * 52;
  const savedHours = Math.floor(savedMinutes / 60);
  const savedRemMin = savedMinutes % 60;

  return NextResponse.json({
    clientsCount,
    employeesCount,
    prospectsCount,
    casesThisMonth: reportsThisMonth,
    savedHours,
    savedRemMin,
    prospectAnalysisThisMonth: prospectReportsThisMonth,
    monthLabel: now.toLocaleDateString("es-ES", { month: "long", year: "numeric" }),
    monthlyChart,
  });
}
