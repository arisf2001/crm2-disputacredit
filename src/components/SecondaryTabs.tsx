"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  MONITORING_PLATFORMS,
  ROLE_LABELS,
  formatDateTime,
  formatUSD,
  getInitials,
} from "@/lib/format";
import { TasksAndEventsPanel } from "./TasksAndEventsPanel";

// 1. NUEVOS CLIENTES
export function NewClientsTab({
  onSelectClient,
  onChanged,
  onToast,
}: {
  onSelectClient: (id: string) => void;
  onChanged: () => void;
  onToast: (msg: string) => void;
}) {
  const [clients, setClients] = useState<
    Array<{
      id: string;
      fullName: string;
      createdAt: string;
      assignedTo: { name: string } | null;
    }>
  >([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/clients?onlyNew=1");
    if (res.ok) {
      const d = await res.json();
      setClients(d.clients || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function markReceived(id: string) {
    await fetch(`/api/clients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_RECEIVED" }),
    });
    onToast("Cliente marcado como recibido");
    load();
    onChanged();
  }

  return (
    <div className="crm-card p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Prospectos convertidos
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Nuevos clientes
          </h2>
        </div>
        <span className="text-xs font-semibold text-slate-500">
          {clients.length} por recibir
        </span>
      </div>

      {clients.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400">
          No hay clientes pendientes por recibir. Cuando un prospecto firme su contrato aparecerá aquí automáticamente.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {clients.map((c) => (
            <div
              key={c.id}
              className="py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => onSelectClient(c.id)}
                className="flex items-center gap-3 text-left"
              >
                <span className="w-9 h-9 rounded-full bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300 font-bold text-xs flex items-center justify-center">
                  N
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {c.fullName}
                  </div>
                  <div className="text-xs text-slate-500">
                    Asignado a {c.assignedTo?.name || "Sin asignar"} ·{" "}
                    {formatDateTime(c.createdAt)}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-2">
                <select
                  className="crm-input text-xs py-1.5 w-44"
                  value={(c as unknown as { onboardingStatus?: string }).onboardingStatus || "DOCS_PENDING"}
                  onChange={async (e) => {
                    await fetch(`/api/clients/${c.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ onboardingStatus: e.target.value }),
                    });
                    onToast("Estado de incorporación actualizado");
                    load();
                  }}
                >
                  <option value="CONTRACT_SIGNED">Contrato firmado</option>
                  <option value="DOCS_PENDING">Documentación pendiente</option>
                  <option value="DOCS_COMPLETE">Documentación completa</option>
                  <option value="REPORT_PENDING">Reporte pendiente</option>
                  <option value="READY_FOR_AUDIT">Listo para auditoría</option>
                  <option value="ONBOARDED">Incorporación completada</option>
                </select>
                <button
                  type="button"
                  onClick={() => markReceived(c.id)}
                  className="crm-btn-secondary text-xs"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Marcar recibido
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 2. PROSPECTOS
export function ProspectsTab({
  onConverted,
  onToast,
}: {
  onConverted: () => void;
  onToast: (msg: string) => void;
}) {
  const [prospects, setProspects] = useState<
    Array<{
      id: string;
      fullName: string;
      email: string | null;
      phone: string | null;
      status: string;
      quotedAmount: number | null;
      contractToken: string;
      reports: Array<{ id: string; status: string; progressMessage: string | null }>;
    }>
  >([]);
  const [analysesThisMonth, setAnalysesThisMonth] = useState(0);
  const [showNew, setShowNew] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [quotedAmount, setQuotedAmount] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/prospects");
    if (res.ok) {
      const d = await res.json();
      setProspects(d.prospects || []);
      setAnalysesThisMonth(d.analysesThisMonth || 0);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createProspect(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        email,
        phone,
        quotedAmount: quotedAmount ? Number(quotedAmount) : undefined,
      }),
    });
    if (res.ok) {
      setShowNew(false);
      setFullName("");
      setEmail("");
      setPhone("");
      setQuotedAmount("");
      onToast("Prospecto agregado");
      load();
    }
  }

  async function uploadAndAnalyzeProspect(prospectId: string, file: File) {
    setBusyId(prospectId);
    try {
      const form = new FormData();
      form.append("prospectId", prospectId);
      form.append("platform", "CREDIT_HERO_SCORE");
      form.append("file", file);
      const up = await fetch("/api/reports", { method: "POST", body: form });
      const upData = await up.json();
      if (up.ok && upData.report?.id) {
        const an = await fetch(`/api/reports/${upData.report.id}/analyze`, {
          method: "POST",
        });
        if (an.ok) {
          onToast("Pre-análisis completado");
          load();
        }
      }
    } finally {
      setBusyId(null);
    }
  }

  function copyContractLink(token: string) {
    const url = `${window.location.origin}/contrato/${token}`;
    navigator.clipboard.writeText(url);
    onToast("Enlace de contrato copiado al portapapeles");
  }

  return (
    <div className="space-y-4">
      <div className="crm-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Pre-venta
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Prospectos
            </h2>
            <p className="text-xs text-slate-500">
              Analiza el crédito de un prospecto antes de venderle y envíale su contrato con firma electrónica.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="crm-btn-primary text-xs"
          >
            <Plus className="w-4 h-4" />
            Nuevo prospecto
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          {analysesThisMonth} análisis este mes · Ilimitado
        </div>

        {prospects.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Aún no hay prospectos registrados.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {prospects.map((p) => {
              const lastRep = p.reports[0];
              return (
                <div
                  key={p.id}
                  className="py-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#0F1B3D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {getInitials(p.fullName)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {p.fullName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {p.email || "Sin correo"} · {p.phone || "Sin teléfono"}
                        {p.quotedAmount ? ` · ${formatUSD(p.quotedAmount)}` : ""}
                      </div>
                      {lastRep?.progressMessage && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {lastRep.progressMessage}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        p.status === "CLIENTE_FIRMADO"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : p.status === "COTIZADO"
                            ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {p.status === "CLIENTE_FIRMADO"
                        ? "Cliente Firmado"
                        : p.status === "COTIZADO"
                          ? "Cotizado"
                          : "Nuevo"}
                    </span>

                    <label className="crm-btn-secondary text-xs py-1.5 cursor-pointer">
                      <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                      {busyId === p.id ? "Analizando..." : "Analizar PDF"}
                      <input
                        type="file"
                        accept=".pdf,.html,.htm,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadAndAnalyzeProspect(p.id, f);
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => copyContractLink(p.contractToken)}
                      className="crm-btn-secondary text-xs py-1.5"
                      title="Copiar enlace de contrato y subida de documentos"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Enlace contrato
                    </button>

                    {p.status !== "CLIENTE_FIRMADO" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/prospects/${p.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "CONVERT_TO_CLIENT" }),
                          });
                          onToast("Prospecto convertido en Nuevo cliente");
                          load();
                          onConverted();
                        }}
                        className="crm-btn-primary text-xs py-1.5"
                      >
                        Convertir
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm("¿Eliminar prospecto?")) return;
                        await fetch(`/api/prospects/${p.id}`, { method: "DELETE" });
                        load();
                      }}
                      className="text-xs text-slate-400 hover:text-red-600 px-2 py-1"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showNew && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setShowNew(false)}
        >
          <form
            onSubmit={createProspect}
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Nuevo prospecto</h3>
              <button type="button" onClick={() => setShowNew(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre completo</label>
              <input
                required
                className="crm-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Correo</label>
                <input
                  type="email"
                  className="crm-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Teléfono</label>
                <input
                  className="crm-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Cotización estimada (US$, opcional)
              </label>
              <input
                type="number"
                step="0.01"
                className="crm-input"
                value={quotedAmount}
                onChange={(e) => setQuotedAmount(e.target.value)}
              />
            </div>
            <button type="submit" className="crm-btn-primary w-full">
              Guardar prospecto
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// 3. NOTIFICACIONES (matches Vaelloo frame_004)
export function NotificationsTab({
  onSelectClient,
  onChanged,
  onToast,
}: {
  onSelectClient: (id: string) => void;
  onChanged: () => void;
  onToast: (msg: string) => void;
}) {
  const [q, setQ] = useState("");
  const [ready, setReady] = useState<
    Array<{
      id: string;
      fullName: string;
      currentRound: number;
      assignedName: string;
      daysPending: number;
    }>
  >([]);
  const [upcoming, setUpcoming] = useState<
    Array<{
      id: string;
      fullName: string;
      currentRound: number;
      assignedName: string;
      daysRemaining: number;
    }>
  >([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/notifications?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const d = await res.json();
      setReady(d.ready || []);
      setUpcoming(d.upcoming || []);
    }
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="crm-card p-6 space-y-4">
        <input
          className="crm-input"
          placeholder="Buscar por nombre"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />

        <div className="flex items-center justify-between pt-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Seguimiento cada 30 días
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Clientes listos para una nueva ronda
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {ready.length} pendientes
          </span>
        </div>

        {ready.length === 0 ? (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
            No hay clientes listos · aparecerán al completar los 30 días de espera.
          </div>
        ) : (
          <div className="space-y-2.5">
            {ready.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onSelectClient(c.id)}
                  className="flex items-center gap-3 text-left"
                >
                  <span className="w-10 h-10 rounded-full bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300 font-bold text-xs flex items-center justify-center">
                    R{c.currentRound}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white uppercase">
                      {c.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      Asignado a {c.assignedName} · {c.daysPending} días pendiente
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/clients/${c.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "MARK_UPDATE_SENT" }),
                    });
                    onToast("Actualización marcada como enviada");
                    load();
                    onChanged();
                  }}
                  className="crm-btn-secondary text-xs font-semibold"
                >
                  Actualización enviada
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming 30-day waitlist */}
      <div className="crm-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              En espera
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Próximamente
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {upcoming.length} clientes
          </span>
        </div>

        {upcoming.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Sin clientes en espera de los 30 días.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcoming.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectClient(c.id)}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-900/40 px-2 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
                    R{c.currentRound}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {c.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      Asignado a {c.assignedName} · Faltan {c.daysRemaining} días
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            ))}
          </div>
        )}
      </div>
      <NotificationsEventsBridge onToast={onToast} />
    </div>
  );
}

function NotificationsEventsBridge({ onToast }: { onToast: (msg: string) => void }) {
  const [events, setEvents] = useState<
    Array<{ id: string; eventType: string; title: string; body: string | null; readAt: string | null; createdAt: string }>
  >([]);
  const loadEvents = useCallback(async () => {
    const res = await fetch("/api/notifications");
    if (res.ok) {
      const d = await res.json();
      setEvents(d.events || []);
    }
  }, []);
  useEffect(() => {
    loadEvents();
  }, [loadEvents]);
  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    onToast("Notificaciones marcadas como leídas");
    loadEvents();
  }
  return <TasksAndEventsPanel events={events} onMarkAllRead={markAllRead} onToast={onToast} />;
}
export function EmployeesTab({
  onChanged,
  onToast,
}: {
  onChanged: () => void;
  onToast: (msg: string) => void;
}) {
  const [employees, setEmployees] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      status: string;
    }>
  >([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("DISPUTER");

  const load = useCallback(async () => {
    const res = await fetch("/api/employees");
    if (res.ok) {
      const d = await res.json();
      setEmployees(d.employees || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addEmployee(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password, role }),
    });
    const d = await res.json();
    if (res.ok) {
      setShowAdd(false);
      setName("");
      setEmail("");
      setPassword("");
      onToast("Acceso creado");
      load();
      onChanged();
    } else {
      onToast(d.error || "Error creando empleado");
    }
  }

  return (
    <div className="crm-card p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Equipo
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Empleados
          </h2>
          <p className="text-xs text-slate-500">
            Consulta el equipo de la agencia y administra sus accesos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="crm-btn-primary text-xs"
        >
          <Plus className="w-4 h-4" />
          Agregar acceso
        </button>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {employees.map((emp) => (
          <div
            key={emp.id}
            className="py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-bold text-xs flex items-center justify-center">
                {getInitials(emp.name)}
              </span>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {emp.name}
                </div>
                <div className="text-xs text-slate-500">
                  {emp.email} · {ROLE_LABELS[emp.role] || emp.role} ·{" "}
                  <span
                    className={
                      emp.status === "ACTIVE"
                        ? "text-emerald-600 font-medium"
                        : "text-amber-600 font-medium"
                    }
                  >
                    {emp.status === "ACTIVE"
                      ? "Acceso activado"
                      : "Pendiente de activar"}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = emp.status === "ACTIVE" ? "PENDING" : "ACTIVE";
                  await fetch(`/api/employees/${emp.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ status: next }),
                  });
                  onToast(
                    next === "ACTIVE" ? "Acceso activado" : "Acceso pausado"
                  );
                  load();
                }}
                className="crm-btn-secondary text-xs py-1.5"
              >
                {emp.status === "ACTIVE" ? "Pausar" : "Activar"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(`¿Eliminar a ${emp.name}?`)) return;
                  const r = await fetch(`/api/employees/${emp.id}`, {
                    method: "DELETE",
                  });
                  if (r.ok) {
                    load();
                    onChanged();
                  } else {
                    const d = await r.json();
                    onToast(d.error || "No se pudo eliminar");
                  }
                }}
                className="text-slate-400 hover:text-red-600 p-1.5"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setShowAdd(false)}
        >
          <form
            onSubmit={addEmployee}
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Agregar acceso al equipo</h3>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre</label>
              <input
                required
                className="crm-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Correo</label>
              <input
                type="email"
                required
                className="crm-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Rol</label>
                <select
                  className="crm-input"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value="ADMIN">Administrador</option>
                  <option value="ASISTENTE">Asistente</option>
                  <option value="CLOSER">Closer</option>
                  <option value="DISPUTER">Disputer</option>
                  <option value="MEDIA_BUYER">Media buyer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Contraseña</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="crm-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="crm-btn-primary w-full">
              Crear acceso
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// 5. PLANTILLAS (matches Vaelloo frame_005)
export function TemplatesTab({
  isAdmin = false,
  onToast,
}: {
  isAdmin?: boolean;
  onToast: (msg: string) => void;
}) {
  const [proCatFilter, setProCatFilter] = useState("ALL");
  const [proTargetFilter, setProTargetFilter] = useState("ALL");
  const [syncingPro, setSyncingPro] = useState(false);

  const [letterTemplates, setLetterTemplates] = useState<
    Array<{
      id: string;
      name: string;
      code: string;
      round: number;
      category: string;
      subcategory?: string | null;
      targetEntity?: string | null;
      applicableLawsJson?: string | null;
      isNative: boolean;
      fileName: string | null;
      bodyText: string;
    }>
  >([]);
  const [contracts, setContracts] = useState<
    Array<{ id: string; name: string; bodyText: string }>
  >([]);
  const [showContracts, setShowContracts] = useState(false);
  const [editingTpl, setEditingTpl] = useState<{
    id: string;
    name: string;
    bodyText: string;
    kind: "LETTER" | "CONTRACT";
  } | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [upName, setUpName] = useState("");
  const [upRound, setUpRound] = useState("1");
  const [upCat, setUpCat] = useState("Colección · Charge-off");
  const [upBody, setUpBody] = useState("");
  const [upFile, setUpFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/templates");
    if (res.ok) {
      const d = await res.json();
      setLetterTemplates(d.letterTemplates || []);
      setContracts(d.contractTemplates || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function uploadTemplate(e: React.FormEvent) {
    e.preventDefault();
    const form = new FormData();
    form.append("name", upName);
    form.append("round", upRound);
    form.append("category", upCat);
    form.append("bodyText", upBody);
    if (upFile) form.append("file", upFile);
    const res = await fetch("/api/templates", { method: "POST", body: form });
    if (res.ok) {
      setShowUpload(false);
      setUpName("");
      setUpBody("");
      setUpFile(null);
      onToast("Plantilla guardada");
      load();
    }
  }

  return (
    <div className="space-y-5">
      <div className="crm-card p-6 space-y-4">
        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          PDF originales
        </span>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Biblioteca por tipo y ronda. Los campos rellenables reciben los datos del cliente automáticamente.
        </p>
        <button
          type="button"
          onClick={() => setShowUpload(true)}
          className="crm-btn-primary text-xs"
        >
          <Plus className="w-4 h-4" />
          Cargar plantilla propia
        </button>
      </div>

      {/* Expandable Contract Templates */}
      <div className="crm-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Firma electrónica
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Plantillas de contrato
            </h3>
            <p className="text-xs text-slate-500">
              Contratos que se envían a los prospectos para firma electrónica.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowContracts((v) => !v)}
            className="crm-btn-secondary text-xs"
          >
            {showContracts ? "Ocultar" : "Expandir"}
          </button>
        </div>

        {showContracts && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
            {contracts.map((c) => (
              <div
                key={c.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-[#2563EB]" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {c.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditingTpl({
                      id: c.id,
                      name: c.name,
                      bodyText: c.bodyText,
                      kind: "CONTRACT",
                    })
                  }
                  className="crm-btn-secondary text-xs py-1.5"
                >
                  Editar contrato
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Letter templates separated into Standard/Custom + Pro Legal Library (58) + Master English R1/R2 */}
      {(() => {
        const standardTpls = letterTemplates.filter(
          (t) => !t.code.startsWith("MASTER_") && !t.code.startsWith("PRO_")
        );
        const proTpls = letterTemplates.filter((t) => t.code.startsWith("PRO_"));
        const filteredPro = proTpls.filter((t) => {
          if (proCatFilter !== "ALL" && t.category !== proCatFilter) return false;
          if (proTargetFilter !== "ALL" && (t.targetEntity || "CRA") !== proTargetFilter) return false;
          return true;
        });
        const masterR1 = letterTemplates.filter((t) => t.code.startsWith("MASTER_P"));
        const masterR2 = letterTemplates.filter((t) => t.code.startsWith("MASTER_S"));
        const renderRow = (tpl: (typeof letterTemplates)[number], badge: string) => (
          <div
            key={tpl.id}
            className="py-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-9 rounded-lg bg-[#0F1B3D] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                {tpl.code.startsWith("MASTER_")
                  ? tpl.code.replace("MASTER_", "")
                  : tpl.code.startsWith("PRO_")
                    ? tpl.code.replace("PRO_", "").slice(0, 6)
                    : `R${tpl.round}`}
              </span>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {tpl.name}
                </div>
                <div className="text-xs text-slate-500">
                  {tpl.fileName || `${tpl.code}.pdf`} · {tpl.subcategory || tpl.category}
                  {tpl.targetEntity ? ` · Destino: ${tpl.targetEntity}` : ""}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {badge}
              </span>
              <button
                type="button"
                onClick={() =>
                  setEditingTpl({
                    id: tpl.id,
                    name: tpl.name,
                    bodyText: tpl.bodyText,
                    kind: "LETTER",
                  })
                }
                className="crm-btn-secondary text-xs py-1.5"
              >
                Ver / editar
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirm(`¿Eliminar definitivamente la plantilla "${tpl.name}"?`)) return;
                    const res = await fetch(`/api/templates?id=${encodeURIComponent(tpl.id)}`, {
                      method: "DELETE",
                    });
                    const d = await res.json().catch(() => ({}));
                    if (res.ok) {
                      onToast("Plantilla eliminada");
                      load();
                    } else {
                      onToast(d.error || "No se pudo eliminar la plantilla");
                    }
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  title="Eliminar plantilla (solo administrador)"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        );

        return (
          <div className="space-y-5">
            {/* Biblioteca Profesional Jurídica (58 plantillas — Categorías A–F + Rondas 1–3 + Furnisher + Debt Collector + Escalación) */}
            <div className="crm-card p-6 space-y-3 border-l-4 border-l-emerald-600">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Biblioteca Profesional Jurídica EE.UU. ({proTpls.length} plantillas activas)
                  </div>
                  <div className="text-xs text-slate-500">
                    Categorías A–F, Rondas 1–3, Furnisher directo (Reg V), Debt Collector (FDCPA §809) y Escalación CFPB
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="crm-input text-xs py-1.5 w-auto"
                    value={proCatFilter}
                    onChange={(e) => setProCatFilter(e.target.value)}
                  >
                    <option value="ALL">Todas las categorías</option>
                    <option value="A_IDENTITY_OWNERSHIP">A. Identidad y titularidad</option>
                    <option value="B_PAYMENT_HISTORY">B. Historial de pagos</option>
                    <option value="C_BALANCES_STATUSES">C. Balances y estados</option>
                    <option value="D_DATES_OBSOLESCENCE">D. Fechas y antigüedad</option>
                    <option value="E_COLLECTIONS">E. Collections</option>
                    <option value="F_SPECIAL_CASES">F. Casos especiales</option>
                    <option value="G_ROUND2_FOLLOWUP">Ronda 2 — Seguimiento</option>
                    <option value="H_ROUND3_ESCALATION">Ronda 3 y Escalación</option>
                    <option value="I_DIRECT_FURNISHER">Furnisher directo (Reg V)</option>
                    <option value="J_DEBT_COLLECTOR">Debt Collector (FDCPA)</option>
                  </select>
                  <select
                    className="crm-input text-xs py-1.5 w-auto"
                    value={proTargetFilter}
                    onChange={(e) => setProTargetFilter(e.target.value)}
                  >
                    <option value="ALL">Todos los destinos</option>
                    <option value="CRA">Burós (CRA)</option>
                    <option value="FURNISHER">Furnisher / Banco</option>
                    <option value="DEBT_COLLECTOR">Debt Collector</option>
                    <option value="REGULATOR">Regulador (CFPB)</option>
                  </select>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={syncingPro}
                      onClick={async () => {
                        setSyncingPro(true);
                        try {
                          const res = await fetch("/api/templates", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "SYNC_PRO_LIBRARY" }),
                          });
                          const d = await res.json();
                          if (res.ok) {
                            onToast(`Biblioteca Profesional sincronizada (${d.synced} plantillas)`);
                            load();
                          } else {
                            onToast(d.error || "Error al sincronizar");
                          }
                        } finally {
                          setSyncingPro(false);
                        }
                      }}
                      className="crm-btn-primary text-xs py-1.5"
                    >
                      {syncingPro ? "Sincronizando..." : "Cargar / Sincronizar 58 plantillas"}
                    </button>
                  )}
                </div>
              </div>
              {filteredPro.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto pr-1">
                  {filteredPro.map((tpl) =>
                    renderRow(
                      tpl,
                      `${tpl.targetEntity || "CRA"} · ${tpl.round > 0 ? `R${tpl.round}` : "Directa"}`
                    )
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-3">
                  No hay plantillas profesionales para este filtro. {isAdmin ? 'Usa "Cargar / Sincronizar 58 plantillas" para cargarlas.' : ""}
                </div>
              )}
            </div>

            <div className="crm-card p-6 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Plantillas estándar y propias ({standardTpls.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {standardTpls.map((tpl) => renderRow(tpl, tpl.isNative ? "Nativa" : "Propia"))}
              </div>
            </div>

            {masterR1.length > 0 && (
              <div className="crm-card p-6 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">
                  Biblioteca Master en Inglés — Primera Ronda (P01–P15 · {masterR1.length} plantillas)
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {masterR1.map((tpl) => renderRow(tpl, "Master R1 · EN"))}
                </div>
              </div>
            )}

            {masterR2.length > 0 && (
              <div className="crm-card p-6 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Biblioteca Master en Inglés — Segunda Ronda (S01–S06 · {masterR2.length} plantillas)
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {masterR2.map((tpl) => renderRow(tpl, "Master R2 · EN"))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {editingTpl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setEditingTpl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingTpl.name}</h3>
              <button type="button" onClick={() => setEditingTpl(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={14}
              className="crm-input font-mono text-xs"
              value={editingTpl.bodyText}
              onChange={(e) =>
                setEditingTpl({ ...editingTpl, bodyText: e.target.value })
              }
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="crm-btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/templates", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      id: editingTpl.id,
                      kind: editingTpl.kind,
                      bodyText: editingTpl.bodyText,
                    }),
                  });
                  setEditingTpl(null);
                  onToast("Plantilla actualizada");
                  load();
                }}
                className="crm-btn-primary"
              >
                Guardar plantilla
              </button>
            </div>
          </div>
        </div>
      )}

      {showUpload && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setShowUpload(false)}
        >
          <form
            onSubmit={uploadTemplate}
            onClick={(e) => e.stopPropagation()}
            className="crm-card w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Cargar plantilla propia</h3>
              <button type="button" onClick={() => setShowUpload(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Nombre</label>
                <input
                  required
                  className="crm-input"
                  value={upName}
                  onChange={(e) => setUpName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ronda</label>
                <input
                  type="number"
                  min={1}
                  className="crm-input"
                  value={upRound}
                  onChange={(e) => setUpRound(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Categoría</label>
              <input
                className="crm-input"
                value={upCat}
                onChange={(e) => setUpCat(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Archivo PDF (opcional)
              </label>
              <input
                type="file"
                accept=".pdf"
                onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Texto base con variables (&#123;&#123;CLIENT_NAME&#125;&#125;, &#123;&#123;ACCOUNTS_LIST&#125;&#125;)
              </label>
              <textarea
                rows={5}
                className="crm-input font-mono text-xs"
                value={upBody}
                onChange={(e) => setUpBody(e.target.value)}
              />
            </div>
            <button type="submit" className="crm-btn-primary w-full">
              <Upload className="w-4 h-4" />
              Guardar plantilla
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// 6. CONEXIÓN
export function ConnectionTab({ onToast }: { onToast: (msg: string) => void }) {
  const [cfg, setCfg] = useState<Record<string, string | number | boolean>>({});
  const [openaiKey, setOpenaiKey] = useState("");
  const [lsKey, setLsKey] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/config");
    if (res.ok) {
      const d = await res.json();
      setCfg(d.config || {});
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          affCreditHero: cfg.affCreditHero || "",
          affSmartCredit: cfg.affSmartCredit || "",
          affMyFreeScoreNow: cfg.affMyFreeScoreNow || "",
          affIdentityIQ: cfg.affIdentityIQ || "",
          openaiModel: cfg.openaiModel || "gpt-4o-mini",
          openaiApiKey: openaiKey || undefined,
          letterstreamApiId: cfg.letterstreamApiId || "",
          letterstreamApiKey: lsKey || undefined,
          mailCostPerLetter: Number(cfg.mailCostPerLetter || 1.8),
        }),
      });
      setOpenaiKey("");
      setLsKey("");
      onToast("Conexiones guardadas");
      load();
    } finally {
      setSaving(false);
    }
  }

  const affKeys: Record<string, string> = {
    CREDIT_HERO_SCORE: "affCreditHero",
    SMARTCREDIT: "affSmartCredit",
    MYFREESCORENOW: "affMyFreeScoreNow",
    IDENTITYIQ: "affIdentityIQ",
  };

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="crm-card p-6 space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Monitoreo · Programas de afiliada
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Programas de afiliada
          </h2>
          <p className="text-xs text-slate-500">
            Usa el enlace de cada proveedor cuando un cliente deba crear su cuenta de monitoreo.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {MONITORING_PLATFORMS.map((p) => {
            const key = affKeys[p.key];
            const val = String(cfg[key] || "");
            return (
              <div
                key={p.key}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300 font-bold text-xs flex items-center justify-center shrink-0">
                    {p.short}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {p.label}
                    </div>
                    <input
                      className="crm-input text-xs py-1.5 mt-1"
                      placeholder="https://... enlace personalizado de tu agencia"
                      value={val}
                      onChange={(e) => setCfg({ ...cfg, [key]: e.target.value })}
                    />
                  </div>
                </div>
                {val ? (
                  <a
                    href={val}
                    target="_blank"
                    rel="noreferrer"
                    className="crm-btn-secondary text-xs shrink-0"
                  >
                    Abrir inscripción
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400 shrink-0">
                    Sin configurar
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* AI & Postal APIs */}
      <div className="crm-card p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Inteligencia Artificial y Correo Postal
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">
              Modelo de IA (OpenAI){" "}
              {cfg.hasOpenaiKey ? (
                <span className="text-emerald-600">· Clave conectada</span>
              ) : null}
            </label>
            <select
              className="crm-input"
              value={String(cfg.openaiModel || "gpt-6.3-astra")}
              onChange={(e) => setCfg({ ...cfg, openaiModel: e.target.value })}
            >
              <option value="gpt-6.3-astra">gpt-6.3-astra (Recomendado — Razonamiento Jurídico Alto)</option>
              <option value="gpt-5.4">gpt-5.4</option>
              <option value="gpt-4.1">gpt-4.1</option>
              <option value="gpt-4o">gpt-4o</option>
              <option value="gpt-4o-mini">gpt-4o-mini</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              Nueva clave OpenAI (opcional)
            </label>
            <input
              type="password"
              className="crm-input"
              placeholder={
                cfg.hasOpenaiKey ? "•••••••• (ya configurada)" : "sk-..."
              }
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              LetterStream API ID{" "}
              {cfg.hasLetterstream ? (
                <span className="text-emerald-600">· Conectado</span>
              ) : null}
            </label>
            <input
              className="crm-input"
              value={String(cfg.letterstreamApiId || "")}
              onChange={(e) =>
                setCfg({ ...cfg, letterstreamApiId: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              Costo por carta postal (US$)
            </label>
            <input
              type="number"
              step="0.01"
              className="crm-input"
              value={String(cfg.mailCostPerLetter ?? 1.8)}
              onChange={(e) =>
                setCfg({ ...cfg, mailCostPerLetter: e.target.value })
              }
            />
          </div>
        </div>
        <button type="submit" disabled={saving} className="crm-btn-primary text-xs">
          {saving ? "Guardando..." : "Guardar conexiones"}
        </button>
      </div>
    </form>
  );
}

// 7. PERFIL (Sesión actual + Seguridad Sesiones activas)
export function ProfileTab({
  employee,
  agencyName,
  onUpdated,
  onToast,
}: {
  employee: { name: string; email: string; role: string };
  agencyName: string;
  onUpdated: () => void;
  onToast: (msg: string) => void;
}) {
  const [sessions, setSessions] = useState<
    Array<{ id: string; deviceLabel: string; lastActivityAt: string }>
  >([]);
  const [currentSessionId, setCurrentSessionId] = useState("");
  const [profileName, setProfileName] = useState(employee.name);
  const [newAgencyName, setNewAgencyName] = useState(agencyName);
  const [newPassword, setNewPassword] = useState("");

  const loadSessions = useCallback(async () => {
    const res = await fetch("/api/sessions");
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
      setCurrentSessionId(d.currentSessionId || "");
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileName,
        agencyName: newAgencyName,
        newPassword: newPassword || undefined,
      }),
    });
    setNewPassword("");
    onToast("Perfil actualizado");
    onUpdated();
  }

  return (
    <div className="space-y-5">
      <form onSubmit={saveProfile} className="crm-card p-6 space-y-4">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
          Sesión actual
        </div>
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#2563EB] text-white font-bold flex items-center justify-center">
            {getInitials(employee.name)}
          </span>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {employee.name}
            </div>
            <div className="text-xs font-semibold uppercase text-slate-400">
              {agencyName} · {employee.email}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div>
            <label className="block text-xs font-semibold mb-1">Tu nombre</label>
            <input
              className="crm-input"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nombre de la agencia</label>
            <input
              className="crm-input"
              value={newAgencyName}
              onChange={(e) => setNewAgencyName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              Nueva contraseña (opcional)
            </label>
            <input
              type="password"
              className="crm-input"
              placeholder="Mínimo 6 caracteres"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
        </div>

        <button type="submit" className="crm-btn-primary text-xs">
          Guardar cambios
        </button>
      </form>

      <div className="crm-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Seguridad
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Sesiones activas
            </h3>
            <p className="text-xs text-slate-500">
              Una sesión se cierra sola tras 12 horas sin uso.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {sessions.length} abierta(s)
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.map((s) => {
            const isCurrent = s.id === currentSessionId;
            return (
              <div
                key={s.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {s.deviceLabel}
                    {isCurrent ? " · esta sesión" : ""}
                  </div>
                  <div className="text-xs text-slate-500">
                    Última actividad: {formatDateTime(s.lastActivityAt)}
                  </div>
                </div>
                {isCurrent ? (
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Actual
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/sessions?id=${s.id}`, { method: "DELETE" });
                      onToast("Sesión cerrada");
                      loadSessions();
                    }}
                    className="crm-btn-secondary text-xs py-1"
                  >
                    Cerrar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
