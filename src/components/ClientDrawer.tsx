"use client";

import { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { MONITORING_PLATFORMS } from "@/lib/format";

export interface SimpleEmployee {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function ClientDrawer({
  employees,
  currentEmployeeId,
  onClose,
  onCreated,
}: {
  employees: SimpleEmployee[];
  currentEmployeeId: string;
  onClose: () => void;
  onCreated: (clientId: string) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [assignedToId, setAssignedToId] = useState(currentEmployeeId);
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [currentRound, setCurrentRound] = useState("1");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [apartment, setApartment] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [zip, setZip] = useState("");
  const [dob, setDob] = useState("");
  const [ssnLast4, setSsnLast4] = useState("");
  const [monitoringPlatform, setMonitoringPlatform] = useState("NONE");

  const [idFront, setIdFront] = useState<File | null>(null);
  const [ssnCard, setSsnCard] = useState<File | null>(null);
  const [proofOfAddress, setProofOfAddress] = useState<File | null>(null);
  const [signedContract, setSignedContract] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const form = new FormData();
      form.append("fullName", fullName);
      form.append("assignedToId", assignedToId);
      form.append("startDate", startDate);
      form.append("currentRound", currentRound);
      form.append("email", email);
      form.append("phone", phone);
      form.append("address", address);
      form.append("apartment", apartment);
      form.append("city", city);
      form.append("state", stateCode);
      form.append("zip", zip);
      form.append("dob", dob);
      form.append("ssnLast4", ssnLast4);
      form.append("monitoringPlatform", monitoringPlatform);
      if (idFront) form.append("idFront", idFront);
      if (ssnCard) form.append("ssnCard", ssnCard);
      if (proofOfAddress) form.append("proofOfAddress", proofOfAddress);
      if (signedContract) form.append("signedContract", signedContract);

      const res = await fetch("/api/clients", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo crear el cliente");
      } else {
        onCreated(data.client.id);
      }
    } catch {
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#111B2E] h-full flex flex-col shadow-2xl border-l border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
              Alta de cliente
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Nuevo cliente
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Nombre completo
            </label>
            <input
              className="crm-input"
              required
              placeholder="Ej. JOSÉ MATOS HERRERA"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Asignado a
              </label>
              <select
                className="crm-input"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
              >
                <option value="">Sin asignar</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de inicio
              </label>
              <input
                type="date"
                className="crm-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ronda inicial
              </label>
              <select
                className="crm-input"
                value={currentRound}
                onChange={(e) => setCurrentRound(e.target.value)}
              >
                {[1, 2, 3, 4, 5, 6].map((r) => (
                  <option key={r} value={String(r)}>
                    Ronda {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Correo
              </label>
              <input
                type="email"
                className="crm-input"
                placeholder="cliente@correo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Teléfono
              </label>
              <input
                className="crm-input"
                placeholder="(305) 555-0147"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Dirección postal
              </label>
              <input
                className="crm-input"
                placeholder="Número y calle"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Apartamento
              </label>
              <input
                className="crm-input"
                placeholder="Opcional"
                value={apartment}
                onChange={(e) => setApartment(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ciudad
              </label>
              <input
                className="crm-input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Estado
              </label>
              <input
                className="crm-input"
                maxLength={2}
                placeholder="NY"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                ZIP
              </label>
              <input
                className="crm-input"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                className="crm-input"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Últimos 4 del Seguro Social
              </label>
              <input
                className="crm-input"
                maxLength={4}
                placeholder="4 dígitos"
                value={ssnLast4}
                onChange={(e) =>
                  setSsnLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
              />
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Solo se conservan los últimos cuatro dígitos.</span>
          </div>

          <div className="pt-2 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Documentos del cliente
            </h3>
            {[
              { label: "Identificación o licencia — frontal", file: idFront, setter: setIdFront },
              { label: "Foto de la tarjeta del Seguro Social", file: ssnCard, setter: setSsnCard },
              { label: "Comprobante de dirección", file: proofOfAddress, setter: setProofOfAddress },
              { label: "Contrato firmado (opcional)", file: signedContract, setter: setSignedContract },
            ].map((slot) => (
              <div
                key={slot.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3"
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {slot.label}
                </div>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => slot.setter(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white dark:file:bg-slate-700 hover:file:bg-slate-800"
                />
                {slot.file && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5 truncate">
                    ✓ {slot.file.name}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="pt-2 space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Conexión de monitoreo
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Opcional: selecciona la plataforma que usa este cliente. Los datos de acceso se pedirán al importar el reporte.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {MONITORING_PLATFORMS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() =>
                    setMonitoringPlatform(
                      monitoringPlatform === p.key ? "NONE" : p.key
                    )
                  }
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold flex items-center gap-2 transition ${
                    monitoringPlatform === p.key
                      ? "border-[#2563EB] bg-blue-50 dark:bg-blue-950/40 text-[#2563EB]"
                      : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[11px] font-bold">
                    {p.short}
                  </span>
                  <span className="truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="sticky bottom-0 bg-white dark:bg-[#111B2E] pt-3 pb-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onClose}
              className="crm-btn-secondary py-2.5"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="crm-btn-primary py-2.5"
            >
              {saving ? "Guardando..." : "Guardar y crear cliente"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
