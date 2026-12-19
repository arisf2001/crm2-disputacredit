"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, X } from "lucide-react";

export interface ViewerItem {
  id: string;
  label: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  pageCount?: number;
  subtitle?: string;
}

export function DocumentViewerModal({
  items,
  initialIndex = 0,
  onClose,
}: {
  items: ViewerItem[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1))
  );
  const current = items[idx];
  if (!current) return null;

  const inlineUrl = `/api/files/${current.filePath}`;
  const downloadUrl = `/api/files/${current.filePath}?download=1`;
  const isPdf =
    current.mimeType.toLowerCase().includes("pdf") ||
    current.fileName.toLowerCase().endsWith(".pdf");

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            {current.pageCount ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 mb-1">
                PDF completo · {current.pageCount} página{current.pageCount === 1 ? "" : "s"}
              </span>
            ) : null}
            <h3 className="text-lg font-bold text-slate-900 dark:text-white truncate">
              {current.label}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {current.fileName}
              {items.length > 1 ? ` · ${idx + 1} de ${items.length}` : ""}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {items.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => setIdx((i) => Math.max(0, i - 1))}
                  className="crm-btn-secondary px-3 py-1.5 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={idx >= items.length - 1}
                  onClick={() => setIdx((i) => Math.min(items.length - 1, i + 1))}
                  className="crm-btn-secondary px-3 py-1.5 text-xs"
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <a
              href={downloadUrl}
              download={current.fileName}
              className="crm-btn-secondary px-3 py-1.5 text-xs"
              title="Descargar"
            >
              <Download className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document tabs if multiple */}
        {items.length > 1 && (
          <div className="px-6 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
            {items.map((it, i) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setIdx(i)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  i === idx
                    ? "border-[#2563EB] text-[#2563EB] bg-blue-50/70 dark:bg-blue-950/40"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {it.label}
              </button>
            ))}
          </div>
        )}

        {/* Action bar for PDFs (matches Vaelloo frame_020) */}
        {isPdf && (
          <div className="px-6 pt-4 pb-2 flex flex-col gap-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={downloadUrl}
                download={current.fileName}
                className="crm-btn-primary py-2.5"
              >
                <Download className="w-4 h-4" />
                Guardar en el dispositivo
              </a>
              <a
                href={downloadUrl}
                download={current.fileName}
                className="crm-btn-secondary py-2.5"
              >
                <FileText className="w-4 h-4" />
                Descarga directa
              </a>
            </div>
            {current.subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {current.subtitle}
              </p>
            )}
          </div>
        )}

        {/* Viewer body */}
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-4 overflow-auto flex items-center justify-center min-h-[420px]">
          {isPdf ? (
            <iframe
              src={inlineUrl}
              title={current.fileName}
              className="w-full h-[65vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
            />
          ) : (
            <img
              src={inlineUrl}
              alt={current.label}
              className="max-w-full max-h-[68vh] object-contain rounded-xl shadow"
            />
          )}
        </div>
      </div>
    </div>
  );
}
