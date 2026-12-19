"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, FileText, ShieldCheck, Upload } from "lucide-react";

interface ContractInfo {
  prospect: {
    fullName: string;
    email: string | null;
    phone: string | null;
    quotedAmount: number | null;
    alreadySigned: boolean;
  };
  agencyName: string;
  contractTitle: string;
  contractText: string;
}

export default function PublicContractPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const [info, setInfo] = useState<ContractInfo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const [signatureName, setSignatureName] = useState("");
  const [address, setAddress] = useState("");
  const [apartment, setApartment] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [zip, setZip] = useState("");
  const [dob, setDob] = useState("");
  const [ssnLast4, setSsnLast4] = useState("");
  const [idFront, setIdFront] = useState<File | null>(null);
  const [ssnCard, setSsnCard] = useState<File | null>(null);
  const [proofOfAddress, setProofOfAddress] = useState<File | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/contract/${token}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "Enlace inválido");
        else {
          setInfo(d);
          if (d.prospect?.alreadySigned) setDone(true);
        }
      })
      .catch(() => setError("No se pudo cargar el contrato"))
      .finally(() => setLoading(false));
  }, [token]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError("");
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("signatureName", signatureName);
      form.append("address", address);
      form.append("apartment", apartment);
      form.append("city", city);
      form.append("state", stateCode);
      form.append("zip", zip);
      form.append("dob", dob);
      form.append("ssnLast4", ssnLast4);
      if (idFront) form.append("idFront", idFront);
      if (ssnCard) form.append("ssnCard", ssnCard);
      if (proofOfAddress) form.append("proofOfAddress", proofOfAddress);

      const res = await fetch(`/api/contract/${token}`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Error al enviar firma");
      else setDone(true);
    } catch {
      setError("Error de conexión");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="text-sm text-slate-500">Cargando contrato...</div>
      </div>
    );
  }

  if (error && !info) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="crm-card max-w-md w-full p-8 text-center">
          <p className="text-red-600 font-medium">{error}</p>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="crm-card max-w-lg w-full p-8 text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h1 className="text-2xl font-bold text-slate-900">
            Contrato firmado y documentos recibidos
          </h1>
          <p className="text-sm text-slate-600">
            Gracias, {info?.prospect.fullName}. Tu expediente ya quedó registrado automáticamente en{" "}
            <strong>{info?.agencyName}</strong>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="crm-card p-6 md:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center font-bold">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#2563EB] uppercase">
                {info?.agencyName} · Firma electrónica
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                {info?.contractTitle}
              </h1>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">
            {info?.contractText}
          </div>
        </div>

        <form onSubmit={onSubmit} className="crm-card p-6 md:p-8 space-y-5">
          <h2 className="text-lg font-bold text-slate-900">
            Datos y documentación del cliente
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Dirección postal
              </label>
              <input
                className="crm-input"
                placeholder="Número y calle"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Apartamento (opcional)
              </label>
              <input
                className="crm-input"
                placeholder="Apt / Suite"
                value={apartment}
                onChange={(e) => setApartment(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Ciudad
              </label>
              <input
                className="crm-input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Estado
              </label>
              <input
                className="crm-input"
                maxLength={2}
                placeholder="FL"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                ZIP
              </label>
              <input
                className="crm-input"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                className="crm-input"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Últimos 4 dígitos del Seguro Social
              </label>
              <input
                className="crm-input"
                maxLength={4}
                placeholder="4 dígitos"
                value={ssnLast4}
                onChange={(e) => setSsnLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {[
              { label: "Identificación frontal (ID)", file: idFront, setter: setIdFront },
              { label: "Foto tarjeta Seguro Social", file: ssnCard, setter: setSsnCard },
              { label: "Comprobante de dirección", file: proofOfAddress, setter: setProofOfAddress },
            ].map((slot) => (
              <label
                key={slot.label}
                className="border border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center text-center cursor-pointer hover:border-[#2563EB] transition"
              >
                <Upload className="w-5 h-5 text-[#2563EB] mb-1.5" />
                <span className="text-xs font-semibold text-slate-700">
                  {slot.label}
                </span>
                <span className="text-[11px] text-slate-500 mt-1 truncate max-w-full">
                  {slot.file ? slot.file.name : "Subir foto o PDF"}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => slot.setter(e.target.files?.[0] || null)}
                />
              </label>
            ))}
          </div>

          <div className="pt-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Firma electrónica (escribe tu nombre completo)
            </label>
            <input
              className="crm-input font-semibold"
              placeholder={info?.prospect.fullName}
              value={signatureName}
              onChange={(e) => setSignatureName(e.target.value)}
              required
            />
            <div className="flex items-center gap-1.5 mt-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
              <span>Solo se conservan los últimos cuatro dígitos del Seguro Social.</span>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="crm-btn-primary w-full py-3"
          >
            {submitting ? "Enviando contrato..." : "Firmar contrato y subir documentos"}
          </button>
        </form>
      </div>
    </div>
  );
}
