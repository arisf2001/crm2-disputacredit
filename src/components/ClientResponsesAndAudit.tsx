"use client";

import { useState } from "react";
import { Upload, Eye, CheckCircle2, AlertTriangle, Trash2, History } from "lucide-react";

export interface BureauResponseItem {
  id: string;
  bureau: string;
  round: number;
  fileName: string;
  mimeType: string;
  filePath: string;
  ocrConfidence: number | null;
  needsHumanReview: boolean;
  outcome: string;
  receivedAt: string;
  notes: string | null;
  letter?: { id: string; title: string; bureau: string | null; round: number } | null;
}

export interface AuditLogItem {
  id: string;
  actorName: string | null;
  action: string;
  summary: string;
  createdAt: string;
}

const OUTCOME_LABELS: Record<string, string> = {
  PENDING_REVIEW: "Pendiente de revisión",
  DELETED: "Eliminada",
  MODIFIED: "Modificada",
  VERIFIED: "Verificada",
  NO_CHANGE: "Sin cambios",
  INSUFFICIENT_INFO: "Información insuficiente",
  INCOMPLETE: "Respuesta incompleta",
};

export function ClientResponsesAndAudit({
  clientId,
  currentRound,
  letters,
  responses,
  auditLogs,
  onRefresh,
  onPreview,
  onToast,
}: {
  clientId: string;
  currentRound: number;
  letters: Array<{ id: string; title: string; round: number }>;
  responses: BureauResponseItem[];
  auditLogs: AuditLogItem[];
  onRefresh: () => void;
  onPreview: (url: string, fileName: string, mimeType: string) => void;
  onToast: (m: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [bureau, setBureau] = useState("UNKNOWN");
  const [letterId, setLetterId] = useState("");
  const [notes, setNotes] = useState("");

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bureau", bureau);
      fd.append("round", String(currentRound));
      if (letterId) fd.append("letterId", letterId);
      if (notes.trim()) fd.append("notes", notes.trim());
      const res = await fetch(`/api/clients/${clientId}/responses`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok) {
        setNotes("");
        onToast("Respuesta subida y procesada (conservando original)");
        onRefresh();
      } else {
        onToast(data.error || "Error subiendo respuesta");
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function updateOutcome(id: string, outcome: string, needsHumanReview = false) {
    const res = await fetch(`/api/responses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, needsHumanReview }),
    });
    if (res.ok) {
      onToast("Resultado actualizado");
      onRefresh();
    }
  }

  async function deleteResponse(id: string) {
    const res = await fetch(`/api/responses/${id}`, { method: "DELETE" });
    if (res.ok) {
      onToast("Respuesta eliminada");
      onRefresh();
    }
  }

  return (
    <div className="space-y-6">
      {/* Bureau Responses Section (Área D) */}
      <div className="crm-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
              Respuestas de los burós ({responses.length})
            </h3>
            <p className="text-xs text-slate-500">
              Acepta PDF, JPG, PNG o escaneos. Conserva siempre el archivo original y marca para revisión humana cuando el OCR no es concluyente.
            </p>
          </div>
          <label className="crm-btn-primary text-xs cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {uploading ? "Procesando..." : "Subir respuesta"}
            <input
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              disabled={uploading}
              onChange={handleUpload}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            className="crm-input text-xs"
            value={bureau}
            onChange={(e) => setBureau(e.target.value)}
          >
            <option value="UNKNOWN">Detectar buró automáticamente</option>
            <option value="EQUIFAX">Equifax</option>
            <option value="EXPERIAN">Experian</option>
            <option value="TRANSUNION">TransUnion</option>
            <option value="CREDITOR">Acreedor / Cobranza</option>
          </select>
          <select
            className="crm-input text-xs"
            value={letterId}
            onChange={(e) => setLetterId(e.target.value)}
          >
            <option value="">Vincular a carta enviada (opcional)</option>
            {letters.map((l) => (
              <option key={l.id} value={l.id}>
                R{l.round} · {l.title}
              </option>
            ))}
          </select>
          <input
            className="crm-input text-xs"
            placeholder="Notas de recepción (opcional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {responses.length === 0 ? (
          <div className="text-xs text-slate-500 py-3">
            Aún no hay respuestas cargadas para este cliente.
          </div>
        ) : (
          <div className="space-y-2.5">
            {responses.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#0F172A] dark:text-white truncate">
                      {r.fileName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      {r.bureau} · R{r.round}
                    </span>
                    {r.needsHumanReview ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Revisión humana
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" /> Revisada
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Recibida: {new Date(r.receivedAt).toLocaleDateString("es-ES")}
                    {r.letter ? ` · Carta: ${r.letter.title}` : ""}
                    {r.ocrConfidence != null
                      ? ` · Confianza extracción: ${Math.round(r.ocrConfidence * 100)}%`
                      : ""}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    className="crm-input text-xs py-1.5 w-44"
                    value={r.outcome}
                    onChange={(e) => updateOutcome(r.id, e.target.value, false)}
                  >
                    {Object.entries(OUTCOME_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onPreview(`/api/files/${r.filePath}`, r.fileName, r.mimeType)
                    }
                    className="crm-btn-secondary text-xs px-2.5 py-1.5"
                    title="Ver original"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteResponse(r.id)}
                    className="crm-btn-danger text-xs px-2.5 py-1.5"
                    title="Eliminar"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log Timeline */}
      <div className="crm-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#2563EB]" />
          <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
            Historial de actividad y auditoría ({auditLogs.length})
          </h3>
        </div>
        {auditLogs.length === 0 ? (
          <div className="text-xs text-slate-500">Sin eventos registrados aún.</div>
        ) : (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
              >
                <div>
                  <span className="font-semibold text-[#0F172A] dark:text-white">
                    {log.actorName || "Sistema"}:
                  </span>{" "}
                  <span className="text-slate-600 dark:text-slate-300">{log.summary}</span>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(log.createdAt).toLocaleString("es-ES", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
