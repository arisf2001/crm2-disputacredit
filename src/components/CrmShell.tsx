"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  ChevronRight,
  DollarSign,
  FileText,
  Home,
  Link2,
  LogOut,
  Moon,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Sun,
  Target,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { getInitials } from "@/lib/format";
import { ClientDrawer, type SimpleEmployee } from "./ClientDrawer";
import { ClientDetailView } from "./ClientDetailView";
import { SalesTab } from "./SalesTab";
import {
  ConnectionTab,
  EmployeesTab,
  NewClientsTab,
  NotificationsTab,
  ProfileTab,
  ProspectsTab,
  TemplatesTab,
} from "./SecondaryTabs";

type TabId =
  | "dashboard"
  | "clientes"
  | "nuevos"
  | "ventas"
  | "prospectos"
  | "notificaciones"
  | "empleados"
  | "plantillas"
  | "conexion"
  | "perfil";

interface MeData {
  employee: { id: string; name: string; email: string; role: string };
  agency: {
    agencyName: string;
    brandSubtitle: string;
    mailCostPerLetter: number;
  };
  badges: { newClients: number; notifications: number };
}

interface DashboardStats {
  clientsCount: number;
  activeClientsCount?: number;
  newClientsThisMonth?: number;
  employeesCount: number;
  prospectsCount: number;
  inRoundCount?: number;
  pendingApprovalLetters?: number;
  sentLettersCount?: number;
  responsesCount?: number;
  upcomingFollowupsCount?: number;
  overdueTasksCount?: number;
  salesThisMonth?: number;
  pendingReceivables?: number;
  commissionsGenerated?: number;
  casesThisMonth: number;
  savedHours: number;
  savedRemMin: number;
  prospectAnalysisThisMonth: number;
  monthLabel: string;
  monthlyChart: Array<{ key: string; label: string; count: number }>;
  monthlySalesChart?: Array<{ key: string; label: string; amount: number }>;
  clientsByEmployee?: Array<{ name: string; count: number }>;
  lettersByMonth?: Array<{ key: string; label: string; count: number }>;
}

interface ClientListItem {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  currentRound: number;
  status: string;
  assignedTo: { id: string; name: string } | null;
}

export function CrmShell({ initialMe }: { initialMe: MeData }) {
  const router = useRouter();
  const [me, setMe] = useState<MeData>(initialMe);
  const [tab, setTab] = useState<TabId>("dashboard");
  const [dark, setDark] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [dash, setDash] = useState<DashboardStats | null>(null);
  const [employees, setEmployees] = useState<SimpleEmployee[]>([]);
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [clientsMeta, setClientsMeta] = useState({
    totalCount: 0,
    unfinishedCount: 0,
    duplicateCount: 0,
  });

  // Client filters
  const [searchQ, setSearchQ] = useState("");
  const [filterEmp, setFilterEmp] = useState("ALL");
  const [filterUnfinished, setFilterUnfinished] = useState(false);
  const [filterDuplicates, setFilterDuplicates] = useState(false);

  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [showNewClient, setShowNewClient] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("crm2_dark");
    if (saved === "1") {
      setDark(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  function toggleDark() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("crm2_dark", next ? "1" : "0");
  }

  const refreshMe = useCallback(async () => {
    const res = await fetch("/api/auth/me");
    if (res.ok) setMe(await res.json());
  }, []);

  const refreshDashboard = useCallback(async () => {
    const res = await fetch("/api/dashboard");
    if (res.ok) setDash(await res.json());
  }, []);

  const refreshEmployees = useCallback(async () => {
    const res = await fetch("/api/employees");
    if (res.ok) {
      const d = await res.json();
      setEmployees(d.employees || []);
    }
  }, []);

  const refreshClients = useCallback(async () => {
    const params = new URLSearchParams();
    if (searchQ) params.set("q", searchQ);
    if (filterEmp !== "ALL") params.set("assignedTo", filterEmp);
    if (filterUnfinished) params.set("unfinished", "1");
    if (filterDuplicates) params.set("duplicates", "1");
    const res = await fetch(`/api/clients?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setClients(d.clients || []);
      setClientsMeta({
        totalCount: d.totalCount || 0,
        unfinishedCount: d.unfinishedCount || 0,
        duplicateCount: d.duplicateCount || 0,
      });
    }
  }, [searchQ, filterEmp, filterUnfinished, filterDuplicates]);

  useEffect(() => {
    refreshDashboard();
    refreshEmployees();
  }, [refreshDashboard, refreshEmployees]);

  useEffect(() => {
    refreshClients();
  }, [refreshClients]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "dashboard", label: "Dashboard", icon: Home },
    { id: "clientes", label: "Clientes", icon: Users },
    {
      id: "nuevos",
      label: "Nuevos clientes",
      icon: UserPlus,
      badge: me.badges.newClients,
    },
    { id: "ventas", label: "Ventas y cobros", icon: DollarSign },
    { id: "prospectos", label: "Prospectos", icon: Target },
    {
      id: "notificaciones",
      label: "Notificaciones",
      icon: Bell,
      badge: me.badges.notifications,
    },
    { id: "empleados", label: "Empleados", icon: Users },
    { id: "plantillas", label: "Plantillas", icon: FileText },
    { id: "conexion", label: "Conexión", icon: Link2 },
    { id: "perfil", label: "Perfil", icon: Settings },
  ];

  const pageTitles: Record<TabId, string> = {
    dashboard: `Hola, ${me.employee.name}`,
    clientes: "Clientes",
    nuevos: "Nuevos clientes",
    ventas: "Ventas y cobros",
    prospectos: "Prospectos",
    notificaciones: "Notificaciones",
    empleados: "Empleados",
    plantillas: "Biblioteca de cartas",
    conexion: "Conexión",
    perfil: "Perfil",
  };

  function openClient(id: string) {
    setSelectedClientId(id);
    setTab("clientes");
  }

  const maxChart = Math.max(
    1,
    ...(dash?.monthlyChart || []).map((m) => m.count)
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1220]">
      {/* Left Vertical Sidebar (exact Vaelloo icon+label rail) */}
      <aside className="hidden md:flex w-[148px] shrink-0 flex-col bg-white dark:bg-[#0F172A] border-r border-[#E5E7EB] dark:border-[#1E293B] sticky top-0 h-screen">
        <div className="px-3 py-4 flex items-center justify-center gap-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white font-extrabold text-xs flex items-center justify-center shadow-xs">
            DC
          </div>
          <div className="text-[11px] font-extrabold leading-tight tracking-tight text-[#0F1B3D] dark:text-white uppercase">
            CRM 2
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSelectedClientId(null);
                }}
                className={`relative w-full flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition ${
                  active
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                }`}
              >
                <div className="relative">
                  <Icon className="w-4 h-4" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center">
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-center leading-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={logout}
            className="w-full flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 max-w-6xl mx-auto w-full">
        {/* Toast */}
        {toast && (
          <div className="fixed top-4 right-4 z-50 rounded-xl bg-emerald-600 text-white px-4 py-2.5 text-xs font-semibold shadow-lg">
            ✓ {toast}
          </div>
        )}

        {/* Top Header */}
        <header className="mb-6 space-y-4">
          <div>
            {tab !== "dashboard" && (
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] mb-1">
                AGENCIA · {me.agency.agencyName}
              </div>
            )}
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-white">
              {pageTitles[tab]}
            </h1>
            {tab === "dashboard" && (
              <div className="inline-flex items-center gap-1.5 mt-1 text-xs font-semibold text-[#2563EB]">
                <PlayCircle className="w-4 h-4" />
                <span>Guía de bienvenida · {me.agency.agencyName}</span>
              </div>
            )}
          </div>

          {/* Top Horizontal Tabs Bar (mirrors Vaelloo) */}
          <div className="flex items-center gap-5 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSelectedClientId(null);
                  }}
                  className={`relative whitespace-nowrap pb-1.5 flex items-center gap-1.5 transition ${
                    active
                      ? "text-[#2563EB] border-b-2 border-[#2563EB]"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Action Row: Dark Mode Toggle + Primary CTA */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleDark}
              title={dark ? "Modo claro" : "Modo oscuro"}
              className="w-10 h-10 rounded-xl bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-amber-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowNewClient(true)}
              className="crm-btn-primary"
            >
              <Plus className="w-4 h-4" />
              {tab === "clientes" ? "Nuevo cliente" : "Agregar cliente"}
            </button>
          </div>
        </header>

        {/* TAB 1: DASHBOARD */}
        {tab === "dashboard" && (
          <div className="space-y-5">
            {/* 4 KPI Cards */}
            <div className="crm-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setTab("clientes")}
                className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition flex items-start justify-between"
              >
                <div>
                  <div className="text-3xl font-bold text-slate-900 dark:text-white">
                    {dash?.clientsCount ?? 0}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Clientes</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 mt-1" />
              </button>

              <button
                type="button"
                onClick={() => setTab("empleados")}
                className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition flex items-start justify-between"
              >
                <div>
                  <div className="text-3xl font-bold text-slate-900 dark:text-white">
                    {dash?.employeesCount ?? 0}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Empleados</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 mt-1" />
              </button>

              <button
                type="button"
                onClick={() => setTab("prospectos")}
                className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition flex items-start justify-between"
              >
                <div>
                  <div className="text-3xl font-bold text-slate-900 dark:text-white">
                    {dash?.prospectsCount ?? 0}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Prospectos</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 mt-1" />
              </button>

              <div className="p-5">
                <div className="text-3xl font-bold text-slate-900 dark:text-white">
                  {dash?.savedHours ?? 0} h{" "}
                  {dash?.savedRemMin ? `${dash.savedRemMin} min` : ""}
                </div>
                <div className="text-xs text-slate-500 mt-1">Tiempo ahorrado</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {dash?.monthLabel || "Este mes"} · {dash?.casesThisMonth ?? 0} casos · vs. 1 h por caso
                </div>
              </div>
            </div>

            {/* Extended Operational KPIs (Área A1 - Real Data) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: "Activos", val: dash?.activeClientsCount ?? 0, onClick: () => setTab("clientes") },
                { label: "Nuevos mes", val: dash?.newClientsThisMonth ?? 0, onClick: () => setTab("nuevos") },
                { label: "En ronda", val: dash?.inRoundCount ?? 0, onClick: () => setTab("clientes") },
                { label: "Por aprobar", val: dash?.pendingApprovalLetters ?? 0, onClick: () => setTab("clientes") },
                { label: "Cartas enviadas", val: dash?.sentLettersCount ?? 0, onClick: () => setTab("clientes") },
                { label: "Respuestas", val: dash?.responsesCount ?? 0, onClick: () => setTab("clientes") },
                { label: "Tareas vencidas", val: dash?.overdueTasksCount ?? 0, onClick: () => setTab("notificaciones") },
                { label: "Ventas mes", val: `$${Math.round(dash?.salesThisMonth ?? 0)}`, onClick: () => setTab("ventas") },
              ].map((kpi) => (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={kpi.onClick}
                  className="crm-card p-3 text-left hover:border-[#2563EB]/40 transition"
                >
                  <div className="text-lg font-bold text-slate-900 dark:text-white">{kpi.val}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{kpi.label}</div>
                </button>
              ))}
            </div>

            {/* PRE-VENTA Card */}
            <div className="crm-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                    Pre-venta
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Análisis de prospectos
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("prospectos")}
                  className="crm-btn-secondary text-xs font-semibold"
                >
                  Ir a Prospectos
                </button>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                {dash?.prospectAnalysisThisMonth ?? 0} análisis este mes · Ilimitado
              </div>
            </div>

            {/* FLUJO PRINCIPAL + Gráfica Mensual */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="crm-card p-6 space-y-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                    Flujo principal
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Tu operación de reparación, organizada
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Desde el alta del cliente hasta el cierre de cada ronda.
                  </p>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2">
                  {["Alta", "Reporte", "Análisis", "Cartas", "Envío", "Cierre"].map(
                    (step, i) => (
                      <div
                        key={step}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 text-center"
                      >
                        <div className="text-[10px] font-bold text-[#2563EB]">
                          0{i + 1}
                        </div>
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                          {step}
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>

              <div className="crm-card p-6 space-y-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                    Crecimiento
                  </div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Clientes agregados por mes
                  </h2>
                </div>
                <div className="h-36 flex items-end gap-3 pt-4">
                  {(dash?.monthlyChart || []).map((m) => {
                    const pct = Math.max(8, Math.round((m.count / maxChart) * 100));
                    return (
                      <div
                        key={m.key}
                        className="flex-1 flex flex-col items-center gap-1.5"
                      >
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          {m.count}
                        </span>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-t-lg h-24 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-[#2563EB] rounded-t-lg transition-all"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {m.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CLIENTES */}
        {tab === "clientes" &&
          (selectedClientId ? (
            <ClientDetailView
              clientId={selectedClientId}
              mailCostPerLetter={me.agency.mailCostPerLetter}
              onBack={() => {
                setSelectedClientId(null);
                refreshClients();
                refreshMe();
              }}
              onToast={showToast}
            />
          ) : (
            <div className="space-y-4">
              {/* Unfinished round banner */}
              <button
                type="button"
                onClick={() => setFilterUnfinished((v) => !v)}
                className={`w-full crm-card px-5 py-3.5 flex items-center justify-between transition ${
                  filterUnfinished ? "ring-2 ring-[#2563EB]" : ""
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white">
                  <Bell className="w-4 h-4 text-[#2563EB]" />
                  <span>Clientes sin terminar ronda</span>
                </div>
                <span className="min-w-[32px] h-7 px-2.5 rounded-full bg-[#2563EB] text-white text-xs font-bold inline-flex items-center justify-center">
                  {clientsMeta.unfinishedCount}
                </span>
              </button>

              {/* Expedientes card */}
              <div className="crm-card p-6 space-y-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                    Expedientes
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                    {clientsMeta.totalCount} clientes
                  </h2>
                </div>

                {/* Search + Assigned filter + Duplicates */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Buscar cliente
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        className="crm-input pl-10"
                        placeholder="Buscar por nombre, teléfono o correo"
                        value={searchQ}
                        onChange={(e) => setSearchQ(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Asignado a
                    </label>
                    <select
                      className="crm-input"
                      value={filterEmp}
                      onChange={(e) => setFilterEmp(e.target.value)}
                    >
                      <option value="ALL">Todos los empleados</option>
                      <option value="UNASSIGNED">Sin asignar</option>
                      {employees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Clientes duplicados
                    </label>
                    <button
                      type="button"
                      onClick={() => setFilterDuplicates((v) => !v)}
                      className={`crm-btn-secondary w-full ${
                        filterDuplicates
                          ? "border-[#2563EB] text-[#2563EB] bg-blue-50/50"
                          : ""
                      }`}
                    >
                      Ver duplicados ({clientsMeta.duplicateCount})
                    </button>
                  </div>
                </div>

                {/* Client rows */}
                {clients.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No hay clientes que coincidan con los filtros. Usa «+ Nuevo cliente» para agregar el primero.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                    {clients.map((c) => (
                      <div
                        key={c.id}
                        className="py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 px-2 rounded-xl transition"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedClientId(c.id)}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                        >
                          <span className="w-10 h-10 rounded-xl bg-[#0F1B3D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(c.fullName)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white uppercase truncate">
                              {c.fullName}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              Asignado a: {c.assignedTo?.name || "Sin asignar"} · Ronda {c.currentRound}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedClientId(c.id)}
                            className="p-1.5 text-slate-400 hover:text-[#2563EB]"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`¿Eliminar a ${c.fullName}?`)) return;
                              await fetch(`/api/clients/${c.id}`, {
                                method: "DELETE",
                              });
                              showToast("Cliente eliminado");
                              refreshClients();
                              refreshDashboard();
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="Eliminar cliente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

        {/* TAB 3: NUEVOS CLIENTES */}
        {tab === "nuevos" && (
          <NewClientsTab
            onSelectClient={openClient}
            onChanged={() => {
              refreshMe();
              refreshClients();
            }}
            onToast={showToast}
          />
        )}

        {/* TAB 4: VENTAS Y COBROS */}
        {tab === "ventas" && <SalesTab clients={clients} onToast={showToast} />}

        {/* TAB 5: PROSPECTOS */}
        {tab === "prospectos" && (
          <ProspectsTab
            onConverted={() => {
              refreshMe();
              refreshClients();
              refreshDashboard();
            }}
            onToast={showToast}
          />
        )}

        {/* TAB 6: NOTIFICACIONES */}
        {tab === "notificaciones" && (
          <NotificationsTab
            onSelectClient={openClient}
            onChanged={refreshMe}
            onToast={showToast}
          />
        )}

        {/* TAB 7: EMPLEADOS */}
        {tab === "empleados" && (
          <EmployeesTab
            onChanged={() => {
              refreshEmployees();
              refreshDashboard();
            }}
            onToast={showToast}
          />
        )}

        {/* TAB 8: PLANTILLAS */}
        {tab === "plantillas" && (
          <TemplatesTab
            isAdmin={me.employee.role.toUpperCase() === "ADMIN"}
            onToast={showToast}
          />
        )}

        {/* TAB 9: CONEXIÓN */}
        {tab === "conexion" && <ConnectionTab onToast={showToast} />}

        {/* TAB 10: PERFIL */}
        {tab === "perfil" && (
          <ProfileTab
            employee={me.employee}
            agencyName={me.agency.agencyName}
            onUpdated={refreshMe}
            onToast={showToast}
          />
        )}
      </main>

      {/* New Client Slide-over Drawer */}
      {showNewClient && (
        <ClientDrawer
          employees={employees}
          currentEmployeeId={me.employee.id}
          onClose={() => setShowNewClient(false)}
          onCreated={(id) => {
            setShowNewClient(false);
            showToast("Cliente agregado · listo para importar reporte");
            refreshClients();
            refreshDashboard();
            openClient(id);
          }}
        />
      )}
    </div>
  );
}
