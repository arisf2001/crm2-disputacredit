"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BUREAU_INFO,
  MONITORING_PLATFORMS,
  businessDaysRemaining,
  formatShortDate,
} from "@/lib/format";
import { DocumentViewerModal, type ViewerItem } from "./DocumentViewerModal";
import {
  ClientResponsesAndAudit,
  type BureauResponseItem,
  type AuditLogItem,
} from "./ClientResponsesAndAudit";

interface ClientDoc {
  id: string;
  type: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  filePath: string;
}

interface ReportRow {
  id: string;
  platform: string;
  accountEmail: string | null;
  reportDate: string;
  fileName: string;
  filePath: string;
  status: string;
  progress: number;
  progressMessage: string | null;
  summaryJson: string | null;
}

interface NegativeItemRow {
  id: string;
  reportId: string;
  bureau: string;
  creditorName: string;
  accountNumber: string | null;
  category: string;
  accountType: string | null;
  statusText: string | null;
  balance: string | null;
  isDisputable: boolean;
  nonDisputableReason: string | null;
  selected: boolean;
  templateType: string;
  reason: string | null;
  instruction: string | null;
}

interface LetterRow {
  id: string;
  round: number;
  title: string;
  recipientType: string;
  recipientName: string;
  pdfPath: string | null;
  pageCount: number;
  includesDocs: boolean;
  groupingMode?: string;
  approvalStatus?: string;
  mailStatus: string;
  trackingNumber: string | null;
  mailCost: number | null;
  deliveredAt?: string | null;
}

interface EngineLetter {
  key: string;
  title: string;
  recipientType: string;
  recipientName: string;
  templateCode: string;
  targetEntity: string;
  itemIds: string[];
  blocked: boolean;
  blockReasons: string[];
  bodyText: string;
  quality?: {
    applicableLaws?: string[];
    missingInfo?: string[];
    violations?: Array<{ rule: string; severity: string; message: string }>;
    passed?: boolean;
  };
}

interface EnginePlan {
  round: number;
  letters: EngineLetter[];
  skipped: Array<{
    itemId: string;
    creditorName: string;
    bureau: string;
    targetEntity: string;
    reason: string;
  }>;
  stats: {
    totalItems: number;
    disputableItems: number;
    letters: number;
    blocked: number;
    skipped: number;
  };
  missingInfo: string[];
  warnings: string[];
}

interface ClientFull {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  apartment: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  dob: string | null;
  ssnLast4: string | null;
  startDate: string;
  currentRound: number;
  status: string;
  onboardingStatus?: string;
  cancellationDeadline: string | null;
  cancelledAt: string | null;
  monitoringPlatform: string;
  monitoringEmail: string | null;
  monitoringPassword: string;
  notes: string | null;
  assignedTo: { id: string; name: string } | null;
  documents: ClientDoc[];
  reports: ReportRow[];
  items: NegativeItemRow[];
  letters: LetterRow[];
  responses?: BureauResponseItem[];
  auditLogs?: AuditLogItem[];
}

const DOC_SLOTS = [
  { type: "ID_FRONT", label: "Identificación frontal" },
  { type: "PROOF_OF_ADDRESS", label: "Comprobante de dirección" },
  { type: "SSN_CARD", label: "Tarjeta del Seguro Social" },
  { type: "SIGNED_CONTRACT", label: "Contrato firmado (opcional)" },
];

export function ClientDetailView({
  clientId,
  mailCostPerLetter,
  onBack,
  onToast,
}: {
  clientId: string;
  mailCostPerLetter: number;
  onBack: () => void;
  onToast: (msg: string) => void;
}) {
  const [client, setClient] = useState<ClientFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; idx: number } | null>(null);

  // Report upload modal
  const [reportModalPlatform, setReportModalPlatform] = useState<string | null>(null);
  const [uploadMode, setUploadMode] = useState<"PDF" | "CREDS">("PDF");
  const [repEmail, setRepEmail] = useState("");
  const [repPass, setRepPass] = useState("");
  const [repDate, setRepDate] = useState(new Date().toISOString().slice(0, 10));
  const [repFile, setRepFile] = useState<File | null>(null);
  const [uploadingRep, setUploadingRep] = useState(false);

  // Notes & monitoring credentials inline edit
  const [monEmail, setMonEmail] = useState("");
  const [monPass, setMonPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [notes, setNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  // Analysis & Letter generation
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [generating, setGenerating] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineCreating, setEngineCreating] = useState(false);
  const [engineCreated, setEngineCreated] = useState(false);
  const [enginePlan, setEnginePlan] = useState<EnginePlan | null>(null);
  const [groupingMode, setGroupingMode] = useState("AUTO");
  const [mailingId, setMailingId] = useState<string | null>(null);
  const [mailingRound, setMailingRound] = useState(false);
  const [finishingRound, setFinishingRound] = useState(false);
  const [activeTemplates, setActiveTemplates] = useState<
    Array<{ code: string; name: string; round: number }>
  >([]);

  const loadClient = useCallback(async () => {
    const [res, tRes] = await Promise.all([
      fetch(`/api/clients/${clientId}`),
      fetch("/api/templates"),
    ]);
    if (res.ok) {
      const data = await res.json();
      setClient(data.client);
      setMonEmail(data.client.monitoringEmail || data.client.email || "");
      setMonPass(data.client.monitoringPassword || "");
      setNotes(data.client.notes || "");
      setRepEmail(data.client.monitoringEmail || data.client.email || "");
    }
    if (tRes.ok) {
      const td = await tRes.json();
      setActiveTemplates(td.letterTemplates || []);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    loadClient();
  }, [loadClient]);

  async function uploadDoc(type: string, file: File) {
    const form = new FormData();
    form.append("type", type);
    form.append("file", file);
    const res = await fetch(`/api/clients/${clientId}/documents`, {
      method: "POST",
      body: form,
    });
    if (res.ok) {
      onToast("Documento cargado correctamente");
      loadClient();
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportModalPlatform) return;
    if (!repFile) {
      onToast("Selecciona el archivo PDF o HTML del reporte");
      return;
    }
    setUploadingRep(true);
    try {
      const form = new FormData();
      form.append("clientId", clientId);
      form.append("platform", reportModalPlatform);
      form.append("accountEmail", repEmail);
      if (repPass) form.append("accountPassword", repPass);
      form.append("reportDate", repDate);
      form.append("file", repFile);
      const res = await fetch("/api/reports", { method: "POST", body: form });
      if (res.ok) {
        setReportModalPlatform(null);
        setRepFile(null);
        onToast("Reporte importado · listo para analizar");
        await loadClient();
      } else {
        const d = await res.json();
        onToast(d.error || "Error subiendo reporte");
      }
    } finally {
      setUploadingRep(false);
    }
  }

  async function runAnalysis(reportId: string) {
    setAnalyzingId(reportId);
    try {
      const res = await fetch(`/api/reports/${reportId}/analyze`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok) {
        onToast(
          `Análisis completado · ${data.summary?.disputableCount ?? 0} partidas disputables`
        );
        await loadClient();
      } else {
        onToast(data.error || "Error al analizar reporte");
      }
    } finally {
      setAnalyzingId(null);
    }
  }

  async function saveMonitoringAndNotes() {
    setSavingNotes(true);
    try {
      await fetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monitoringEmail: monEmail,
          monitoringPassword: monPass,
          notes,
        }),
      });
      onToast("Cambios guardados");
      loadClient();
    } finally {
      setSavingNotes(false);
    }
  }

  async function updateItem(itemId: string, patch: Record<string, unknown>) {
    await fetch(`/api/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    setClient((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.id === itemId ? { ...it, ...patch } : it
            ),
          }
        : prev
    );
  }

  async function generateLetters() {
    setGenerating(true);
    try {
      const res = await fetch("/api/letters/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, groupingMode }),
      });
      const data = await res.json();
      if (res.ok) {
        onToast(`${data.count} cartas PDF generadas en borrador (requieren aprobación antes de enviar)`);
        await loadClient();
      } else {
        onToast(data.error || "Error generando cartas");
      }
    } finally {
      setGenerating(false);
    }
  }

  async function previewDisputeEngine() {
    setEngineOpen(true);
    setEngineLoading(true);
    setEngineCreated(false);
    setEnginePlan(null);
    try {
      const res = await fetch("/api/disputes/engine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, mode: "PLAN", groupingMode }),
      });
      const data = await res.json();
      if (res.ok) setEnginePlan(data.plan);
      else onToast(data.error || "Error ejecutando el motor de disputa");
    } catch {
      onToast("No se pudo contactar el motor de disputa");
    } finally {
      setEngineLoading(false);
    }
  }

  async function createDisputeEngineLetters() {
    setEngineCreating(true);
    try {
      const res = await fetch("/api/disputes/engine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, mode: "CREATE", groupingMode }),
      });
      const data = await res.json();
      if (res.ok) {
        setEnginePlan(data.plan);
        setEngineCreated(true);
        onToast(
          `${data.createdLetters.length} carta(s) creadas en borrador` +
            (data.blockedLetters.length ? ` · ${data.blockedLetters.length} bloqueada(s)` : "")
        );
        await loadClient();
      } else {
        onToast(data.error || "Error creando cartas del motor");
      }
    } catch {
      onToast("No se pudo contactar el motor de disputa");
    } finally {
      setEngineCreating(false);
    }
  }

  async function approveLetter(letterId: string, action: "APPROVE" | "REJECT" | "MARK_DELIVERED") {
    const res = await fetch(`/api/letters/${letterId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok) {
      onToast(
        action === "APPROVE"
          ? "Carta aprobada para envío"
          : action === "REJECT"
            ? "Carta rechazada"
            : "Entrega confirmada"
      );
      await loadClient();
    } else {
      onToast(data.error || "No se pudo actualizar la carta");
    }
  }

  async function approveAllLetters() {
    const res = await fetch(`/api/letters/ALL_CLIENT_${clientId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE_ALL_CLIENT" }),
    });
    const data = await res.json();
    if (res.ok) {
      onToast("Todas las cartas en borrador fueron aprobadas");
      await loadClient();
    } else {
      onToast(data.error || "Sin permiso para aprobar");
    }
  }

  async function mailSingleLetter(letterId: string) {
    if (!confirm("¿Confirmas el envío postal real de esta carta aprobada vía LetterStream?")) return;
    setMailingId(letterId);
    try {
      const res = await fetch(`/api/letters/${letterId}`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        onToast(`Carta enviada · Tracking ${data.letter?.trackingNumber || "OK"}`);
        await loadClient();
      } else {
        onToast(data.error || "No se pudo enviar la carta");
      }
    } finally {
      setMailingId(null);
    }
  }

  async function mailEntireRound() {
    if (!confirm("¿Confirmas el envío postal real de todas las cartas APROBADAS de esta ronda?")) return;
    setMailingRound(true);
    try {
      const res = await fetch("/api/letters/mail-round", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      const data = await res.json();
      if (res.ok) {
        onToast(
          data.sentCount > 0
            ? `${data.sentCount} carta(s) enviadas por correo postal`
            : data.errors?.[0] || "No se enviaron cartas"
        );
        await loadClient();
      } else {
        onToast(data.error || "Error enviando ronda");
      }
    } finally {
      setMailingRound(false);
    }
  }

  async function finishRound() {
    setFinishingRound(true);
    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "FINISH_ROUND" }),
      });
      if (res.ok) {
        onToast("Ronda terminada · seguimiento programado a 30 días en Notificaciones");
        await loadClient();
      }
    } finally {
      setFinishingRound(false);
    }
  }

  if (loading || !client) {
    return (
      <div className="crm-card p-8 text-center text-sm text-slate-500">
        Cargando expediente...
      </div>
    );
  }

  const cancelDays = businessDaysRemaining(client.cancellationDeadline);
  const fullAddress = [
    client.address,
    client.apartment,
    client.city,
    client.state,
    client.zip,
  ]
    .filter(Boolean)
    .join(", ");

  const disputableItems = client.items.filter((i) => i.isDisputable);
  const selectedItems = disputableItems.filter((i) => i.selected);
  const estimatedPdfs = (() => {
    if (selectedItems.length === 0) return 0;
    const bureaus = new Set(selectedItems.map((i) => i.bureau)).size;
    const bGroups = new Set(
      selectedItems
        .filter((i) => ["HARD_INQUIRY", "LATE_PAYMENT", "PERSONAL_INFO"].includes(i.category))
        .map((i) => `${i.bureau}:${i.templateType}`)
    ).size;
    const cGroups = new Set(
      selectedItems
        .filter((i) => !["HARD_INQUIRY", "LATE_PAYMENT", "PERSONAL_INFO"].includes(i.category))
        .map((i) => i.creditorName.trim().toUpperCase())
    ).size;
    return bureaus + bGroups + cGroups;
  })();

  const viewerDocs: ViewerItem[] = client.documents.map((d) => ({
    id: d.id,
    label: DOC_SLOTS.find((s) => s.type === d.type)?.label || d.fileName,
    fileName: d.fileName,
    filePath: d.filePath,
    mimeType: d.mimeType,
  }));

  const latestReport = client.reports[0];
  const analyzedReports = client.reports.filter((r) => r.status === "ANALYZED");
  const latestReportBusy = Boolean(
    latestReport &&
      (analyzingId === latestReport.id || latestReport.status === "ANALYZING")
  );

  function scrollToReportPlatforms() {
    document
      .getElementById("report-platforms")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="space-y-5 pb-24">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-[#2563EB]"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver a Clientes
      </button>

      {/* Top Client Summary Card */}
      <div className="crm-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300 mb-2">
              {client.status === "WAITING_REPORT"
                ? "Esperando reporte"
                : client.status === "IN_ROUND"
                  ? `En Ronda ${client.currentRound}`
                  : client.status === "WAITING_30_DAYS"
                    ? "En espera (30 días)"
                    : client.status === "CANCELLED"
                      ? "Cancelado"
                      : "Listo para ronda"}
            </span>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white uppercase">
              {client.fullName}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {client.email || "Sin correo"} · {client.phone || "Sin teléfono"}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500 dark:text-slate-400">
            <div className="font-semibold uppercase tracking-wide text-slate-400">
              Dirección postal
            </div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
              {fullAddress || "Pendiente"}
            </div>
          </div>
        </div>

        {/* 4-step status strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            {
              title: "Alta",
              sub: "Datos básicos guardados",
              done: true,
            },
            {
              title: "Reporte",
              sub:
                client.reports.length > 0
                  ? `${client.reports.length} importado(s)`
                  : "Listo para importar",
              done: client.reports.length > 0,
            },
            {
              title: "Análisis",
              sub:
                analyzedReports.length > 0
                  ? `${disputableItems.length} disputables`
                  : client.items.length > 0
                    ? `${disputableItems.length} disputables`
                    : "Pendiente",
              done: analyzedReports.length > 0,
            },
            {
              title: "Disputa",
              sub:
                client.letters.length > 0
                  ? `${client.letters.length} cartas listas`
                  : "Sin disputas enviadas",
              done: client.letters.length > 0,
            },
          ].map((step) => (
            <div
              key={step.title}
              className={`rounded-xl border p-3.5 ${
                step.done
                  ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                  : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40"
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                {step.done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                {step.title}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {step.sub}
              </div>
            </div>
          ))}
        </div>

        {/* 3-day cancellation window banner */}
        {cancelDays > 0 && client.status !== "CANCELLED" && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Contrato firmado · Periodo de cancelación
              </div>
              <p className="text-xs text-amber-900 dark:text-amber-200 mt-0.5">
                Quedan {cancelDays} día(s) hábil(es) para que el cliente pueda cancelar sin penalidad. Al vencer pasará a «Listo para ronda».
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!confirm("¿Registrar cancelación de este cliente?")) return;
                await fetch(`/api/clients/${clientId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "CANCEL_CLIENT" }),
                });
                onToast("Cancelación registrada");
                loadClient();
              }}
              className="crm-btn-secondary text-xs text-red-600 border-red-200"
            >
              Registrar cancelación
            </button>
          </div>
        )}

        {/* Info strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <div className="text-slate-400 font-semibold uppercase">Asignado a</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {client.assignedTo?.name || "Sin asignar"}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold uppercase">Inicio del servicio</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {formatShortDate(client.startDate)}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold uppercase">Ronda actual</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              Ronda {client.currentRound}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold uppercase">SSN (Últimos 4)</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {client.ssnLast4 ? `XXX-XX-${client.ssnLast4}` : "Pendiente"}
            </div>
          </div>
        </div>
      </div>

      {/* Dispute Process Gate */}
      <div className="crm-card p-6 space-y-4 border-l-4 border-l-[#2563EB]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Ruta de disputa
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {client.reports.length === 0
                ? "1. Agrega el reporte del cliente"
                : analyzedReports.length === 0
                  ? "2. Analiza el reporte importado"
                  : disputableItems.length === 0
                    ? "3. Sin partidas disputables"
                    : "3. Revisa las partidas y genera las cartas"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {client.reports.length === 0
                ? "Sin reporte no se pueden identificar partidas, fundamentos ni destinatarios. Importa el PDF o HTML del buró para comenzar."
                : analyzedReports.length === 0
                  ? "El reporte está cargado pero aún no se ha analizado. Ejecuta el análisis para extraer las partidas disputables."
                  : disputableItems.length === 0
                    ? "El reporte fue analizado, pero no se encontraron partidas disputables. Revisa el expediente o importa un reporte más reciente."
                    : `${disputableItems.length} partida(s) disputable(s) en ${analyzedReports.length} reporte(s) analizado(s). El motor selecciona plantilla, destinatario y fundamentos por ronda.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {client.reports.length === 0 ? (
              <button
                type="button"
                onClick={scrollToReportPlatforms}
                className="crm-btn-primary text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                Agregar reporte
              </button>
            ) : analyzedReports.length === 0 ? (
              <>
                <button
                  type="button"
                  disabled={latestReportBusy || !latestReport}
                  onClick={() => latestReport && runAnalysis(latestReport.id)}
                  className="crm-btn-primary text-xs"
                >
                  {latestReportBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {latestReportBusy ? "Analizando..." : "Analizar reporte"}
                </button>
                <button
                  type="button"
                  onClick={scrollToReportPlatforms}
                  className="crm-btn-secondary text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Agregar otro
                </button>
              </>
            ) : disputableItems.length === 0 ? (
              <button
                type="button"
                onClick={scrollToReportPlatforms}
                className="crm-btn-primary text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                Agregar otro reporte
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={engineLoading}
                  onClick={previewDisputeEngine}
                  className="crm-btn-primary text-xs"
                >
                  {engineLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  {engineLoading ? "Analizando..." : "Analizar con motor"}
                </button>
                <button
                  type="button"
                  onClick={scrollToReportPlatforms}
                  className="crm-btn-secondary text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Agregar otro
                </button>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              client.reports.length > 0
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Reporte: {client.reports.length > 0 ? `${client.reports.length} cargado(s)` : "pendiente"}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              analyzedReports.length > 0
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Análisis: {analyzedReports.length > 0 ? "completado" : "pendiente"}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              disputableItems.length > 0
                ? "bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-300"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Partidas: {disputableItems.length}
          </span>
        </div>
      </div>

      {/* Documents Card */}
      <div className="crm-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Documentos del cliente
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Identificación, Seguro Social, comprobante de dirección y contrato firmado. Se anexan automáticamente al final de cada carta PDF.
            </p>
          </div>
          {viewerDocs.length > 0 && (
            <button
              type="button"
              onClick={() => setViewer({ items: viewerDocs, idx: 0 })}
              className="crm-btn-secondary text-xs"
            >
              <Eye className="w-3.5 h-3.5" />
              Ver documentos ({viewerDocs.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DOC_SLOTS.map((slot) => {
            const doc = client.documents.find((d) => d.type === slot.type);
            const docIdx = viewerDocs.findIndex((v) => v.id === doc?.id);
            return (
              <div
                key={slot.type}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {slot.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {doc
                        ? `${doc.fileName} · ${(doc.fileSize / 1024 / 1024).toFixed(1)} MB`
                        : "Sin archivo"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {doc && (
                    <button
                      type="button"
                      onClick={() =>
                        setViewer({ items: viewerDocs, idx: Math.max(0, docIdx) })
                      }
                      className="crm-btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      Ver
                    </button>
                  )}
                  <label className="crm-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {doc ? "Cambiar" : "Subir"}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadDoc(slot.type, f);
                      }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Monitoring Platform Selector + Credentials + Notes */}
      <div id="report-platforms" className="crm-card p-6 space-y-5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Monitoreo
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Selecciona la plataforma del cliente
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Haz clic en la plataforma para importar el reporte PDF/HTML o guardar sus credenciales.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MONITORING_PLATFORMS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setReportModalPlatform(p.key)}
              className={`rounded-xl border p-3.5 flex items-center justify-between text-left transition ${
                client.monitoringPlatform === p.key
                  ? "border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30"
                  : "border-slate-200 dark:border-slate-800 hover:border-[#2563EB]"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-[#2563EB]">
                  {p.short}
                </span>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {p.label}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Importar reporte
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Correo de monitoreo
            </label>
            <input
              className="crm-input"
              value={monEmail}
              onChange={(e) => setMonEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Contraseña
            </label>
            <div className="flex gap-2">
              <input
                type={showPass ? "text" : "password"}
                className="crm-input"
                placeholder="No guardada"
                value={monPass}
                onChange={(e) => setMonPass(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="crm-btn-secondary px-3 text-xs shrink-0"
              >
                {showPass ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Datos adicionales
          </label>
          <textarea
            rows={2}
            className="crm-input"
            placeholder="CFPB o alguna nota"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <button
          type="button"
          onClick={saveMonitoringAndNotes}
          disabled={savingNotes}
          className="crm-btn-primary text-xs"
        >
          {savingNotes ? "Guardando..." : "Guardar cambios"}
        </button>
      </div>

      {/* Reports History Card */}
      <div className="crm-card p-6 space-y-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
            Historial · Reportes importados
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Reportes importados
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Los tres burós se revisan en paralelo y el avance se guarda automáticamente.
          </p>
        </div>

        {client.reports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500">
            Aún no hay reportes importados. Selecciona una plataforma arriba para subir el PDF del cliente.
          </div>
        ) : (
          <div className="space-y-3">
            {client.reports.map((rep) => {
              const isBusy = analyzingId === rep.id || rep.status === "ANALYZING";
              const platLabel =
                MONITORING_PLATFORMS.find((p) => p.key === rep.platform)?.label ||
                rep.platform;
              return (
                <div
                  key={rep.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {platLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          rep.status === "ANALYZED"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : isBusy
                              ? "bg-blue-50 text-[#2563EB]"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {rep.status === "ANALYZED"
                          ? "Analizado"
                          : isBusy
                            ? "Analizando..."
                            : "Cargado"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {formatShortDate(rep.reportDate)} · {rep.fileName}
                    </div>
                    {rep.progressMessage && (
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {rep.progressMessage}
                      </div>
                    )}
                    {isBusy && (
                      <div className="mt-2 w-full max-w-md h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-[#2563EB] w-2/3 animate-pulse rounded-full" />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runAnalysis(rep.id)}
                      className="crm-btn-primary text-xs"
                    >
                      {isBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {rep.status === "ANALYZED"
                        ? "Analizar de nuevo"
                        : "Analizar reporte"}
                    </button>
                    <a
                      href={`/api/files/${rep.filePath}?download=1`}
                      className="crm-btn-secondary px-2.5 py-2"
                      title="Descargar reporte"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm("¿Eliminar este reporte?")) return;
                        await fetch(`/api/reports/${rep.id}`, { method: "DELETE" });
                        loadClient();
                      }}
                      className="crm-btn-danger text-xs px-3"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar reporte
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Negative Items Card (matches Vaelloo frame_015) */}
      {client.items.length > 0 && (
        <div className="crm-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Partidas negativas y cartas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                El sistema calcula la ronda y asigna PPL, Inquiries o Latepayment según el tipo detectado. Puedes cambiar la carta manualmente.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">
                {client.items.length} partida(s) detectada(s)
              </span>
              <button
                type="button"
                onClick={() =>
                  setExpandedIds(
                    expandedIds.size === client.items.length
                      ? new Set()
                      : new Set(client.items.map((i) => i.id))
                  )
                }
                className="crm-btn-secondary text-xs py-1.5"
              >
                {expandedIds.size === client.items.length
                  ? "Contraer todas"
                  : "Expandir todas"}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>
              <strong>Reason and Instruction por carta</strong> — Se aplican las reglas automáticas según el tipo de cuenta y la ronda; puedes editarlas manualmente.
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {client.items.map((item) => {
              const bInfo = BUREAU_INFO[item.bureau] || {
                short: item.bureau.slice(0, 2),
                color: "#0F1B3D",
              };
              const isOpen = expandedIds.has(item.id);
              return (
                <div key={item.id} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.isDisputable && (
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) =>
                            updateItem(item.id, { selected: e.target.checked })
                          }
                          className="w-4 h-4 rounded accent-[#2563EB]"
                        />
                      )}
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: bInfo.color }}
                      >
                        {bInfo.short}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {item.creditorName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.accountType || item.category}
                          {item.accountNumber ? ` · ${item.accountNumber}` : ""}
                          {item.balance ? ` · ${item.balance}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!item.isDisputable ? (
                        <span className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 text-xs font-semibold">
                          No disputable
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-xs font-medium">
                          Revisar
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          })
                        }
                        className="crm-btn-secondary px-3 py-1.5 text-xs"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        Expandir contenido
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 ml-12 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      {item.nonDisputableReason && (
                        <div className="text-xs text-red-600 dark:text-red-400 font-medium">
                          {item.nonDisputableReason}
                        </div>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Tipo de carta
                          </label>
                          <select
                            className="crm-input text-xs"
                            value={
                              activeTemplates.some((t) => t.code === item.templateType)
                                ? item.templateType
                                : activeTemplates[0]?.code || item.templateType
                            }
                            onChange={(e) =>
                              updateItem(item.id, { templateType: e.target.value })
                            }
                          >
                            {(() => {
                              const std = activeTemplates.filter((t) => !t.code.startsWith("MASTER_"));
                              const r1 = activeTemplates.filter((t) => t.code.startsWith("MASTER_P"));
                              const r2 = activeTemplates.filter((t) => t.code.startsWith("MASTER_S"));
                              return (
                                <>
                                  {std.length > 0 && (
                                    <optgroup label="Plantillas estándar / propias">
                                      {std.map((t) => (
                                        <option key={t.code} value={t.code}>
                                          {t.name}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                  {r1.length > 0 && (
                                    <optgroup label="Master Inglés — Ronda 1 (P01–P15)">
                                      {r1.map((t) => (
                                        <option key={t.code} value={t.code}>
                                          {t.name}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                  {r2.length > 0 && (
                                    <optgroup label="Master Inglés — Ronda 2 (S01–S06)">
                                      {r2.map((t) => (
                                        <option key={t.code} value={t.code}>
                                          {t.name}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                </>
                              );
                            })()}
                          </select>
                        </div>
                        <div className="flex items-end">
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.isDisputable}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  isDisputable: e.target.checked,
                                  selected: e.target.checked,
                                })
                              }
                            />
                            Marcar como disputable
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Reason
                        </label>
                        <input
                          className="crm-input text-xs"
                          value={item.reason || ""}
                          onChange={(e) =>
                            updateItem(item.id, { reason: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Instruction
                        </label>
                        <input
                          className="crm-input text-xs"
                          value={item.instruction || ""}
                          onChange={(e) =>
                            updateItem(item.id, { instruction: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Generated Letters Section (matches Vaelloo frame_019 & frame_021) */}
      {client.letters.length > 0 && (
        <div className="crm-card p-6 space-y-4">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {client.letters.length} cartas generadas. Cada PDF termina con identificación, tarjeta del Seguro Social y comprobante de dirección.
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Cartas listas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Descarga todas juntas en un ZIP o cada PDF por separado.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {client.letters.some((l) => l.approvalStatus !== "APPROVED") && (
                <button
                  type="button"
                  onClick={approveAllLetters}
                  className="crm-btn-primary text-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Aprobar todas las cartas
                </button>
              )}
              <button
                type="button"
                disabled={mailingRound}
                onClick={mailEntireRound}
                className="crm-btn-secondary text-xs"
              >
                <Mail className="w-3.5 h-3.5" />
                {mailingRound
                  ? "Enviando ronda..."
                  : `Enviar ronda ${client.currentRound} por correo (US$${mailCostPerLetter.toFixed(2)}/carta)`}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm("¿Eliminar todas las cartas generadas de este cliente?"))
                    return;
                  await fetch(`/api/letters/ALL_CLIENT_${client.id}`, {
                    method: "DELETE",
                  });
                  onToast("Cartas eliminadas");
                  loadClient();
                }}
                className="crm-btn-danger text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar todas
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`/api/letters/zip?clientId=${client.id}`}
              className="crm-btn-primary text-xs"
            >
              <Download className="w-4 h-4" />
              Descargar todas las cartas generadas
            </a>
            <button
              type="button"
              disabled={finishingRound}
              onClick={finishRound}
              className="crm-btn-secondary text-xs font-semibold"
            >
              {finishingRound
                ? "Cerrando ronda..."
                : "Dar por terminada esta ronda"}
            </button>
          </div>

          <div className="text-xs text-slate-500">
            Un ZIP con {client.letters.length} PDFs individuales.
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {client.letters.map((letter) => (
              <div
                key={letter.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-[#0F1B3D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    R{letter.round}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {letter.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          letter.approvalStatus === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700"
                            : letter.approvalStatus === "REJECTED"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {letter.approvalStatus === "APPROVED"
                          ? "Aprobada"
                          : letter.approvalStatus === "REJECTED"
                            ? "Rechazada"
                            : "Pendiente aprobación"}
                      </span>
                      <span>
                        {letter.mailStatus === "SENT"
                          ? `Enviada · Tracking: ${letter.trackingNumber || "OK"}${letter.deliveredAt ? " · Entregada" : ""}`
                          : "Correo físico: Sin enviar por correo"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {letter.approvalStatus !== "APPROVED" && (
                    <button
                      type="button"
                      onClick={() => approveLetter(letter.id, "APPROVE")}
                      className="crm-btn-secondary text-xs border-emerald-300 text-emerald-700"
                    >
                      Aprobar
                    </button>
                  )}
                  {letter.mailStatus === "SENT" && !letter.deliveredAt && (
                    <button
                      type="button"
                      onClick={() => approveLetter(letter.id, "MARK_DELIVERED")}
                      className="crm-btn-secondary text-xs"
                    >
                      Marcar entregada
                    </button>
                  )}
                  {letter.pdfPath && (
                    <button
                      type="button"
                      onClick={() =>
                        setViewer({
                          items: [
                            {
                              id: letter.id,
                              label: letter.title,
                              fileName: letter.title,
                              filePath: letter.pdfPath!,
                              mimeType: "application/pdf",
                              pageCount: letter.pageCount,
                              subtitle:
                                "El PDF incluye la carta y, al final, identificación, Seguro Social y comprobante de dirección.",
                            },
                          ],
                          idx: 0,
                        })
                      }
                      className="crm-btn-primary text-xs px-4"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Ver y guardar PDF
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={mailingId === letter.id || letter.mailStatus === "SENT"}
                    onClick={() => mailSingleLetter(letter.id)}
                    className="crm-btn-secondary text-xs"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {mailingId === letter.id
                      ? "Enviando..."
                      : letter.mailStatus === "SENT"
                        ? "Enviada"
                        : "Enviar correo postal"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/letters/${letter.id}`, {
                        method: "DELETE",
                      });
                      loadClient();
                    }}
                    className="crm-btn-danger text-xs px-3"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bureau Responses + Audit Log (Áreas D & Seguridad) */}
      <ClientResponsesAndAudit
        clientId={client.id}
        currentRound={client.currentRound}
        letters={client.letters.map((l) => ({ id: l.id, title: l.title, round: l.round }))}
        responses={client.responses || []}
        auditLogs={client.auditLogs || []}
        onRefresh={loadClient}
        onPreview={(url, fileName, mimeType) =>
          setViewer({
            items: [
              {
                id: fileName,
                label: fileName,
                fileName,
                filePath: url.replace(/^\/api\/files\//, ""),
                mimeType,
              },
            ],
            idx: 0,
          })
        }
        onToast={onToast}
      />

      {/* Dark Navy Sticky Footer Bar (matches Vaelloo frame_015 & frame_016) */}
      {disputableItems.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 md:left-[164px] z-30">
          <div className="max-w-5xl mx-auto rounded-2xl bg-[#0B1633] text-white px-5 py-3.5 shadow-2xl border border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold">
                {selectedItems.length} de {disputableItems.length} partidas disputables seleccionadas
              </div>
              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2 mt-0.5">
                <span>{estimatedPdfs} PDFs estimados</span>
                <select
                  value={groupingMode}
                  onChange={(e) => setGroupingMode(e.target.value)}
                  className="bg-slate-800 text-white border border-slate-600 rounded-lg px-2 py-0.5 text-xs"
                >
                  <option value="AUTO">Agrupar: Automático (buró + acreedor)</option>
                  <option value="BY_BUREAU">Por buró</option>
                  <option value="BY_CREDITOR">Por acreedor</option>
                  <option value="BY_ACCOUNT">Por cuenta individual</option>
                  <option value="BY_TYPE">Por tipo de disputa</option>
                  <option value="BY_ROUND">Por ronda</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={engineLoading}
                onClick={previewDisputeEngine}
                className="crm-btn-secondary px-4 py-2.5"
              >
                {engineLoading ? "Analizando..." : "Motor de disputa"}
              </button>
              <button
                type="button"
                disabled={generating || selectedItems.length === 0}
                onClick={generateLetters}
                className="crm-btn-primary px-6 py-2.5"
              >
                {generating ? "Generando cartas..." : "Generar cartas"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Upload Slide-over (matches Vaelloo frame_010) */}
      {reportModalPlatform && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
          onClick={() => setReportModalPlatform(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#111B2E] h-full p-6 flex flex-col shadow-2xl border-l border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                  {MONITORING_PLATFORMS.find((p) => p.key === reportModalPlatform)
                    ?.label || reportModalPlatform}
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Importar reporte
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReportModalPlatform(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-5">
              <button
                type="button"
                onClick={() => setUploadMode("CREDS")}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  uploadMode === "CREDS"
                    ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:bg-blue-950/40"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                Conexión con correo y contraseña
              </button>
              <button
                type="button"
                onClick={() => setUploadMode("PDF")}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  uploadMode === "PDF"
                    ? "border-[#2563EB] bg-blue-50 text-[#2563EB] dark:bg-blue-950/40"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                Subir reporte PDF
              </button>
            </div>

            <form onSubmit={submitReport} className="space-y-4 flex-1 flex flex-col">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Correo de la cuenta
                </label>
                <input
                  type="email"
                  className="crm-input"
                  value={repEmail}
                  onChange={(e) => setRepEmail(e.target.value)}
                />
              </div>

              {uploadMode === "CREDS" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contraseña de la cuenta
                  </label>
                  <input
                    type="password"
                    className="crm-input"
                    value={repPass}
                    onChange={(e) => setRepPass(e.target.value)}
                  />
                </div>
              )}

              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                Sube el reporte descargado desde la app. Después podrás iniciar el análisis por buró.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Fecha del reporte
                </label>
                <input
                  type="date"
                  className="crm-input"
                  value={repDate}
                  onChange={(e) => setRepDate(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reporte PDF o HTML
                </label>
                <input
                  type="file"
                  accept=".pdf,.html,.htm,.txt"
                  required
                  onChange={(e) => setRepFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white"
                />
              </div>

              <div className="mt-auto grid grid-cols-2 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReportModalPlatform(null)}
                  className="crm-btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploadingRep}
                  className="crm-btn-primary"
                >
                  {uploadingRep ? "Cargando..." : "Cargar reporte"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {engineOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEngineOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#111B2E] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Motor de disputa
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                  Ronda {enginePlan?.round ?? client.currentRound}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Selección por ronda, destinatario y respuesta previa. Las cartas se crean en borrador y requieren aprobación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEngineOpen(false)}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {engineLoading && (
              <div className="py-12 text-center text-sm text-slate-500">Analizando partidas y plantillas...</div>
            )}

            {!engineLoading && enginePlan && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    ["Cartas", enginePlan.stats.letters],
                    ["Bloqueadas", enginePlan.stats.blocked],
                    ["Omitidas", enginePlan.stats.skipped],
                    ["Partidas", enginePlan.stats.disputableItems],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                      <div className="text-xl font-bold text-slate-900 dark:text-white">{value}</div>
                    </div>
                  ))}
                </div>

                {enginePlan.letters.length > 0 && (
                  <div className="space-y-2">
                    {enginePlan.letters.map((letter) => (
                      <div
                        key={letter.key}
                        className={`rounded-xl border p-3 ${
                          letter.blocked
                            ? "border-amber-300 bg-amber-50 dark:bg-amber-950/20"
                            : "border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {letter.title}
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {letter.targetEntity} · {letter.templateCode}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          {letter.recipientName} · {letter.itemIds.length} partida(s)
                        </div>
                        {letter.quality?.applicableLaws?.length ? (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {letter.quality.applicableLaws.join(" · ")}
                          </div>
                        ) : null}
                        {letter.blocked && (
                          <ul className="mt-2 space-y-1 text-xs text-amber-800 dark:text-amber-300">
                            {letter.blockReasons.map((reason, idx) => (
                              <li key={idx}>• {reason}</li>
                            ))}
                          </ul>
                        )}
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[11px] font-semibold text-[#2563EB]">
                            Ver carta
                          </summary>
                          <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                            {letter.bodyText}
                          </pre>
                        </details>
                      </div>
                    ))}
                  </div>
                )}

                {enginePlan.letters.length === 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-400">
                    No hay cartas para esta ronda. Revisa las partidas seleccionadas, la información faltante o los motivos de omisión.
                  </div>
                )}

                {enginePlan.missingInfo.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Información faltante
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {enginePlan.missingInfo.map((info, idx) => (
                        <li key={idx}>• {info}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {enginePlan.skipped.length > 0 && (
                  <details className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-slate-500">
                      Partidas omitidas ({enginePlan.skipped.length})
                    </summary>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {enginePlan.skipped.map((skip, idx) => (
                        <li key={idx}>
                          • {skip.creditorName} ({skip.bureau}, {skip.targetEntity}): {skip.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setEngineOpen(false)} className="crm-btn-secondary">
                    Cerrar
                  </button>
                  <button
                    type="button"
                    disabled={engineCreating || engineCreated || enginePlan.letters.length === 0}
                    onClick={createDisputeEngineLetters}
                    className="crm-btn-primary"
                  >
                    {engineCreating
                      ? "Creando..."
                      : engineCreated
                        ? "Cartas creadas"
                        : "Crear cartas en borrador"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {viewer && (
        <DocumentViewerModal
          items={viewer.items}
          initialIndex={viewer.idx}
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
