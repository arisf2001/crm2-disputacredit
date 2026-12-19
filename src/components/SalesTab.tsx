"use client";

import { useCallback, useEffect, useState } from "react";
import { DollarSign, Plus, X } from "lucide-react";
import { formatShortDate, formatUSD } from "@/lib/format";

interface SalesData {
  month: string;
  summary: {
    totalSold: number;
    salesCount: number;
    totalCollected: number;
    totalReceivable: number;
    totalOverdue: number;
    overdueClientsCount: number;
  };
  employeeStats: Array<{
    employeeId: string;
    name: string;
    salesCount: number;
    sold: number;
    collected: number;
    commissionType: string;
    commissionValue: number;
    commissionAmount: number;
  }>;
  employees: Array<{
    id: string;
    name: string;
    commissionType: string;
    commissionValue: number;
  }>;
  sales: Array<{
    id: string;
    clientId: string;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    overdueAmount: number;
    saleDate: string;
    status: string;
    client: { id: string; fullName: string };
    seller: { id: string; name: string } | null;
  }>;
}

export function SalesTab({
  clients,
  onToast,
}: {
  clients: Array<{ id: string; fullName: string }>;
  onToast: (msg: string) => void;
}) {
  const now = new Date();
  const [month, setMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  );
  const [data, setData] = useState<SalesData | null>(null);
  const [addCommEmp, setAddCommEmp] = useState("");
  const [showNewSale, setShowNewSale] = useState(false);

  // New sale form
  const [saleClientId, setSaleClientId] = useState("");
  const [saleSellerId, setSaleSellerId] = useState("");
  const [saleTotal, setSaleTotal] = useState("750");
  const [salePaid, setSalePaid] = useState("250");
  const [saleInst, setSaleInst] = useState("3");

  // Payment modal
  const [paySaleId, setPaySaleId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/sales?month=${month}`);
    if (res.ok) setData(await res.json());
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  async function updateCommission(
    empId: string,
    commissionType: string,
    commissionValue: number
  ) {
    await fetch(`/api/employees/${empId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commissionType, commissionValue }),
    });
    onToast("Comisión actualizada");
    load();
  }

  async function createSale(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: saleClientId,
        sellerId: saleSellerId || undefined,
        totalAmount: Number(saleTotal),
        paidAmount: Number(salePaid),
        installmentsCount: Number(saleInst),
      }),
    });
    if (res.ok) {
      setShowNewSale(false);
      onToast("Venta registrada");
      load();
    } else {
      const d = await res.json();
      onToast(d.error || "Error registrando venta");
    }
  }

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paySaleId) return;
    const res = await fetch(`/api/sales/${paySaleId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECORD_PAYMENT",
        amount: Number(payAmount),
      }),
    });
    if (res.ok) {
      setPaySaleId(null);
      setPayAmount("");
      onToast("Pago registrado");
      load();
    }
  }

  const commissionedEmps = (data?.employees || []).filter(
    (e) => e.commissionType !== "NONE"
  );
  const nonCommissionedEmps = (data?.employees || []).filter(
    (e) => e.commissionType === "NONE"
  );

  return (
    <div className="space-y-6">
      {/* Month Summary Card */}
      <div className="crm-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Resumen del mes
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Ventas y cobros
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="crm-input w-auto text-xs"
            />
            <button
              type="button"
              onClick={() => setShowNewSale(true)}
              className="crm-btn-primary text-xs"
            >
              <Plus className="w-4 h-4" />
              Nueva venta
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Vendido
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
              {formatUSD(data?.summary.totalSold)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {data?.summary.salesCount || 0} ventas
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Cobrado
            </div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">
              {formatUSD(data?.summary.totalCollected)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Pagos del mes</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Por cobrar
            </div>
            <div className="text-2xl font-bold text-[#2563EB] mt-1">
              {formatUSD(data?.summary.totalReceivable)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Saldo de las ventas
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Vencido
            </div>
            <div className="text-2xl font-bold text-red-600 mt-1">
              {formatUSD(data?.summary.totalOverdue)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {data?.summary.overdueClientsCount || 0} cliente(s) con cuotas vencidas
            </div>
          </div>
        </div>
      </div>

      {/* Employee Sales & Commissions Table (matches Vaelloo frame_003) */}
      <div className="crm-card p-6 space-y-5">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          La comisión se calcula sobre lo cobrado en el mes de las ventas de cada empleado. El vendedor es quien creó el prospecto en el sistema.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-4">Empleado</th>
                <th className="py-2.5 px-3">Ventas</th>
                <th className="py-2.5 px-3">Vendido</th>
                <th className="py-2.5 px-3">Cobrado</th>
                <th className="py-2.5 pl-3">Comisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.employeeStats || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400 text-xs">
                    Sin ventas registradas en este mes.
                  </td>
                </tr>
              ) : (
                data?.employeeStats.map((st) => (
                  <tr key={st.employeeId}>
                    <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white uppercase">
                      {st.name}
                    </td>
                    <td className="py-3 px-3">{st.salesCount}</td>
                    <td className="py-3 px-3 font-medium">
                      {formatUSD(st.sold)}
                    </td>
                    <td className="py-3 px-3 font-medium">
                      {formatUSD(st.collected)}
                    </td>
                    <td className="py-3 pl-3">
                      {st.commissionType === "NONE" ? (
                        <span className="text-xs text-slate-400">Sin comisión</span>
                      ) : (
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatUSD(st.commissionAmount)}{" "}
                          <span className="text-xs font-normal text-slate-500">
                            (
                            {st.commissionType === "PERCENT"
                              ? `${st.commissionValue}%`
                              : `${formatUSD(st.commissionValue)} por venta`}
                            )
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Comisiones de los empleados panel */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              ▾ Comisiones de los empleados
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Solo aparecen quienes ganan comisión. Quien no está en la lista puede vender igual, pero no gana comisión.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {commissionedEmps.map((emp) => (
              <div
                key={emp.id}
                className="rounded-xl bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-900 dark:text-white">
                    {emp.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCommission(emp.id, "NONE", 0)}
                    className="text-[11px] text-slate-400 hover:text-red-600"
                  >
                    Quitar
                  </button>
                </div>
                <select
                  className="crm-input text-xs py-1.5"
                  value={emp.commissionType}
                  onChange={(e) =>
                    updateCommission(emp.id, e.target.value, emp.commissionValue)
                  }
                >
                  <option value="PERCENT">% de lo cobrado</option>
                  <option value="FIXED_PER_SALE">$ por venta</option>
                </select>
                <div className="flex items-center gap-2">
                  {emp.commissionType === "FIXED_PER_SALE" && (
                    <span className="text-sm font-bold text-slate-500">$</span>
                  )}
                  <input
                    type="number"
                    className="crm-input text-xs py-1.5 w-24"
                    defaultValue={emp.commissionValue}
                    onBlur={(e) =>
                      updateCommission(
                        emp.id,
                        emp.commissionType,
                        Number(e.target.value)
                      )
                    }
                  />
                  {emp.commissionType === "PERCENT" && (
                    <span className="text-sm font-bold text-slate-500">%</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <select
              className="crm-input text-xs max-w-xs"
              value={addCommEmp}
              onChange={(e) => setAddCommEmp(e.target.value)}
            >
              <option value="">Elige un empleado</option>
              {nonCommissionedEmps.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!addCommEmp}
              onClick={() => {
                updateCommission(addCommEmp, "PERCENT", 10);
                setAddCommEmp("");
              }}
              className="crm-btn-secondary text-xs"
            >
              Agregar con %
            </button>
            <button
              type="button"
              disabled={!addCommEmp}
              onClick={() => {
                updateCommission(addCommEmp, "FIXED_PER_SALE", 100);
                setAddCommEmp("");
              }}
              className="crm-btn-secondary text-xs"
            >
              Agregar con $ por venta
            </button>
          </div>
        </div>
      </div>

      {/* Client Sales & Balances */}
      <div className="crm-card p-6 space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Ventas y saldos
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Clientes
          </h3>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {(data?.sales || []).length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              No hay ventas registradas todavía.
            </div>
          ) : (
            data?.sales.map((s) => (
              <div
                key={s.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
                    <DollarSign className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {s.client.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {s.seller?.name?.toUpperCase() || "AGENCIA"} ·{" "}
                      {formatShortDate(s.saleDate)}
                      {s.overdueAmount > 0 && (
                        <span className="text-red-600 font-semibold">
                          {" "}
                          · Vencido {formatUSD(s.overdueAmount)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {formatUSD(s.totalAmount)}
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        s.balanceDue <= 0 ? "text-emerald-600" : "text-amber-600"
                      }`}
                    >
                      {s.balanceDue <= 0
                        ? "Pagado"
                        : `Debe ${formatUSD(s.balanceDue)}`}
                    </div>
                  </div>
                  {s.balanceDue > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPaySaleId(s.id);
                        setPayAmount(String(s.balanceDue));
                      }}
                      className="crm-btn-secondary text-xs py-1.5"
                    >
                      Registrar pago
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const next = (s as unknown as { commissionStatus?: string }).commissionStatus === "PAID" ? "PENDING" : "PAID";
                      await fetch(`/api/sales/${s.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "SETTLE_COMMISSION", commissionStatus: next }),
                      });
                      onToast(next === "PAID" ? "Comisión liquidada" : "Comisión marcada pendiente");
                      load();
                    }}
                    className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border ${
                      (s as unknown as { commissionStatus?: string }).commissionStatus === "PAID"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {(s as unknown as { commissionStatus?: string }).commissionStatus === "PAID"
                      ? "Comisión pagada"
                      : "Liquidar comisión"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* New Sale Modal */}
      {showNewSale && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setShowNewSale(false)}
        >
          <form
            onSubmit={createSale}
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Registrar nueva venta</h3>
              <button type="button" onClick={() => setShowNewSale(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Cliente</label>
              <select
                required
                className="crm-input"
                value={saleClientId}
                onChange={(e) => setSaleClientId(e.target.value)}
              >
                <option value="">Selecciona un cliente</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Vendedor</label>
              <select
                className="crm-input"
                value={saleSellerId}
                onChange={(e) => setSaleSellerId(e.target.value)}
              >
                <option value="">Usuario actual</option>
                {(data?.employees || []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Total (US$)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  className="crm-input"
                  value={saleTotal}
                  onChange={(e) => setSaleTotal(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Pago inicial</label>
                <input
                  type="number"
                  step="0.01"
                  className="crm-input"
                  value={salePaid}
                  onChange={(e) => setSalePaid(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Cuotas</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  className="crm-input"
                  value={saleInst}
                  onChange={(e) => setSaleInst(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="crm-btn-primary w-full">
              Guardar venta
            </button>
          </form>
        </div>
      )}

      {/* Payment Modal */}
      {paySaleId && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setPaySaleId(null)}
        >
          <form
            onSubmit={recordPayment}
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-sm p-6 space-y-4"
          >
            <h3 className="text-base font-bold">Registrar abono / pago</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">Monto (US$)</label>
              <input
                type="number"
                step="0.01"
                required
                className="crm-input"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaySaleId(null)}
                className="crm-btn-secondary"
              >
                Cancelar
              </button>
              <button type="submit" className="crm-btn-primary">
                Guardar pago
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
