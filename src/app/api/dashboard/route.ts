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
  const in14Days = new Date(now.getTime() + 14 * 86400000);

  const [
    clientsCount,
    activeClientsCount,
    newClientsThisMonth,
    employeesCount,
    prospectsCount,
    inRoundCount,
    pendingApprovalLetters,
    sentLettersCount,
    responsesCount,
    upcomingFollowupsCount,
    overdueTasksCount,
    reportsThisMonth,
    prospectReportsThisMonth,
    allClients,
    allSales,
    allLetters,
    employees,
  ] = await Promise.all([
    prisma.client.count(),
    prisma.client.count({ where: { status: { not: "CANCELLED" } } }),
    prisma.client.count({ where: { createdAt: { gte: monthStart } } }),
    prisma.employee.count(),
    prisma.prospect.count({ where: { convertedClientId: null } }),
    prisma.client.count({ where: { status: "IN_ROUND" } }),
    prisma.disputeLetter.count({ where: { approvalStatus: "DRAFT" } }),
    prisma.disputeLetter.count({ where: { mailStatus: "SENT" } }),
    prisma.bureauResponse.count(),
    prisma.client.count({
      where: {
        status: { not: "CANCELLED" },
        nextRoundDueAt: { lte: in14Days },
      },
    }),
    prisma.task.count({
      where: { status: { not: "DONE" }, dueDate: { lt: now } },
    }),
    prisma.creditReport.count({
      where: { createdAt: { gte: monthStart }, status: "ANALYZED" },
    }),
    prisma.creditReport.count({
      where: { createdAt: { gte: monthStart }, prospectId: { not: null } },
    }),
    prisma.client.findMany({
      select: { createdAt: true, status: true, assignedToId: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.sale.findMany({
      include: { seller: { select: { commissionType: true, commissionValue: true } } },
    }),
    prisma.disputeLetter.findMany({
      select: { createdAt: true, mailStatus: true, mailedAt: true },
    }),
    prisma.employee.findMany({ select: { id: true, name: true } }),
  ]);

  // Last 6 months buckets (real data only)
  const months: Array<{ key: string; label: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("es-ES", { month: "short" });
    months.push({ key, label: label.charAt(0).toUpperCase() + label.slice(1) });
  }

  const monthlyChart = months.map((m) => ({ ...m, count: 0 }));
  const monthlySalesChart = months.map((m) => ({ ...m, amount: 0 }));
  const lettersByMonth = months.map((m) => ({ ...m, count: 0 }));

  const cMap = new Map(monthlyChart.map((m) => [m.key, m]));
  const sMap = new Map(monthlySalesChart.map((m) => [m.key, m]));
  const lMap = new Map(lettersByMonth.map((m) => [m.key, m]));

  const statusCounts: Record<string, number> = {};
  const empClientCounts: Record<string, number> = {};

  for (const c of allClients) {
    const k = `${c.createdAt.getFullYear()}-${String(c.createdAt.getMonth() + 1).padStart(2, "0")}`;
    const entry = cMap.get(k);
    if (entry) entry.count++;
    statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    const empId = c.assignedToId || "UNASSIGNED";
    empClientCounts[empId] = (empClientCounts[empId] || 0) + 1;
  }

  let salesThisMonth = 0;
  let pendingReceivables = 0;
  let commissionsGenerated = 0;

  for (const s of allSales) {
    const k = `${s.saleDate.getFullYear()}-${String(s.saleDate.getMonth() + 1).padStart(2, "0")}`;
    const entry = sMap.get(k);
    if (entry) entry.amount += s.totalAmount;
    if (s.saleDate >= monthStart) salesThisMonth += s.totalAmount;
    pendingReceivables += Math.max(0, s.totalAmount - s.paidAmount);
    if (s.seller) {
      if (s.seller.commissionType === "PERCENT") {
        commissionsGenerated += (s.paidAmount * s.seller.commissionValue) / 100;
      } else if (s.seller.commissionType === "FIXED") {
        commissionsGenerated += s.seller.commissionValue;
      }
    }
  }

  for (const l of allLetters) {
    const refDate = l.mailedAt || l.createdAt;
    const k = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, "0")}`;
    const entry = lMap.get(k);
    if (entry) entry.count++;
  }

  const empNameMap = new Map(employees.map((e) => [e.id, e.name]));
  const clientsByEmployee = Object.entries(empClientCounts)
    .map(([id, count]) => ({
      name: id === "UNASSIGNED" ? "Sin asignar" : empNameMap.get(id) || "Empleado",
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const roundsByStatus = Object.entries(statusCounts).map(([status, count]) => ({
    status,
    count,
  }));

  const savedMinutes = reportsThisMonth * 52;
  const savedHours = Math.floor(savedMinutes / 60);
  const savedRemMin = savedMinutes % 60;

  return NextResponse.json({
    clientsCount,
    activeClientsCount,
    newClientsThisMonth,
    employeesCount,
    prospectsCount,
    inRoundCount,
    pendingApprovalLetters,
    sentLettersCount,
    responsesCount,
    upcomingFollowupsCount,
    overdueTasksCount,
    salesThisMonth,
    pendingReceivables,
    commissionsGenerated,
    casesThisMonth: reportsThisMonth,
    savedHours,
    savedRemMin,
    prospectAnalysisThisMonth: prospectReportsThisMonth,
    monthLabel: now.toLocaleDateString("es-ES", { month: "long", year: "numeric" }),
    monthlyChart,
    monthlySalesChart,
    clientsByEmployee,
    roundsByStatus,
    lettersByMonth,
  });
}
