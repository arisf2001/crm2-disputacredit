import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const now = new Date();
  const monthParam =
    searchParams.get("month") ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [yr, mo] = monthParam.split("-").map((n) => parseInt(n, 10));
  const monthStart = new Date(yr || now.getFullYear(), (mo || now.getMonth() + 1) - 1, 1);
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);

  const [monthSales, allSales, employees] = await Promise.all([
    prisma.sale.findMany({
      where: { saleDate: { gte: monthStart, lt: monthEnd } },
      orderBy: { saleDate: "desc" },
      include: {
        client: { select: { id: true, fullName: true } },
        seller: { select: { id: true, name: true, commissionType: true, commissionValue: true } },
        installments: { orderBy: { dueDate: "asc" } },
      },
    }),
    prisma.sale.findMany({
      orderBy: { saleDate: "desc" },
      include: {
        client: { select: { id: true, fullName: true } },
        seller: { select: { id: true, name: true } },
        installments: { orderBy: { dueDate: "asc" } },
      },
    }),
    prisma.employee.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        commissionType: true,
        commissionValue: true,
      },
    }),
  ]);

  let totalSold = 0;
  let totalCollected = 0;
  let totalReceivable = 0;
  let totalOverdue = 0;
  let overdueClientsSet = new Set<string>();

  for (const s of monthSales) {
    totalSold += s.totalAmount;
    totalCollected += s.paidAmount;
    totalReceivable += Math.max(0, s.totalAmount - s.paidAmount);
  }

  for (const s of allSales) {
    for (const inst of s.installments) {
      if (inst.status !== "PAID" && inst.dueDate < now) {
        totalOverdue += inst.amount;
        overdueClientsSet.add(s.clientId);
      }
    }
  }

  // Per-employee sales & commissions for the selected month
  const empStatsMap = new Map<
    string,
    {
      employeeId: string;
      name: string;
      salesCount: number;
      sold: number;
      collected: number;
      commissionType: string;
      commissionValue: number;
      commissionAmount: number;
    }
  >();

  for (const e of employees) {
    empStatsMap.set(e.id, {
      employeeId: e.id,
      name: e.name,
      salesCount: 0,
      sold: 0,
      collected: 0,
      commissionType: e.commissionType,
      commissionValue: e.commissionValue,
      commissionAmount: 0,
    });
  }

  for (const s of monthSales) {
    if (!s.sellerId) continue;
    const st = empStatsMap.get(s.sellerId);
    if (!st) continue;
    st.salesCount++;
    st.sold += s.totalAmount;
    st.collected += s.paidAmount;
  }

  const employeeStats = Array.from(empStatsMap.values())
    .map((st) => {
      let comm = 0;
      if (st.commissionType === "PERCENT") {
        comm = (st.collected * st.commissionValue) / 100;
      } else if (st.commissionType === "FIXED_PER_SALE") {
        comm = st.salesCount * st.commissionValue;
      }
      return { ...st, commissionAmount: Number(comm.toFixed(2)) };
    })
    .filter((st) => st.salesCount > 0 || st.commissionType !== "NONE")
    .sort((a, b) => b.sold - a.sold);

  const enrichedSales = allSales.map((s) => {
    const overdueAmt = s.installments
      .filter((i) => i.status !== "PAID" && i.dueDate < now)
      .reduce((acc, i) => acc + i.amount, 0);
    return {
      ...s,
      balanceDue: Math.max(0, s.totalAmount - s.paidAmount),
      overdueAmount: overdueAmt,
    };
  });

  return NextResponse.json({
    month: monthParam,
    summary: {
      totalSold,
      salesCount: monthSales.length,
      totalCollected,
      totalReceivable,
      totalOverdue,
      overdueClientsCount: overdueClientsSet.size,
    },
    employeeStats,
    employees,
    sales: enrichedSales,
  });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const totalAmount = Number(body.totalAmount || 0);
  const initialPayment = Number(body.paidAmount || 0);
  const installmentsCount = Math.max(1, parseInt(String(body.installmentsCount || "1"), 10));
  const sellerId = body.sellerId || auth.employee.id;

  if (!clientId || totalAmount <= 0) {
    return NextResponse.json(
      { error: "Selecciona un cliente y un monto válido." },
      { status: 400 }
    );
  }

  const paid = Math.min(totalAmount, Math.max(0, initialPayment));
  const status = paid >= totalAmount ? "PAID" : "ACTIVE";
  const saleDate = body.saleDate ? new Date(body.saleDate) : new Date();

  const sale = await prisma.sale.create({
    data: {
      clientId,
      sellerId,
      totalAmount,
      paidAmount: paid,
      saleDate: Number.isNaN(saleDate.getTime()) ? new Date() : saleDate,
      status,
      notes: body.notes ? String(body.notes).trim() : null,
    },
  });

  const remaining = Math.max(0, totalAmount - paid);
  if (remaining > 0) {
    const perInst = Number((remaining / installmentsCount).toFixed(2));
    for (let i = 1; i <= installmentsCount; i++) {
      const due = new Date(sale.saleDate);
      due.setMonth(due.getMonth() + i);
      await prisma.installment.create({
        data: {
          saleId: sale.id,
          amount: i === installmentsCount ? Number((remaining - perInst * (installmentsCount - 1)).toFixed(2)) : perInst,
          dueDate: due,
          status: "PENDING",
        },
      });
    }
  }

  return NextResponse.json({ sale }, { status: 201 });
}
