export function formatUSD(amount: number | null | undefined): string {
  const val = Number(amount || 0);
  return `US$${val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-ES", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-ES", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function addBusinessDays(start: Date, businessDays: number): Date {
  const result = new Date(start);
  let added = 0;
  while (added < businessDays) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return result;
}

export function businessDaysRemaining(deadline: string | Date | null | undefined): number {
  if (!deadline) return 0;
  const end = typeof deadline === "string" ? new Date(deadline) : deadline;
  const now = new Date();
  if (end <= now) return 0;
  let count = 0;
  const cur = new Date(now);
  while (cur < end) {
    cur.setDate(cur.getDate() + 1);
    const day = cur.getDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export const BUREAU_INFO: Record<
  string,
  { short: string; name: string; address: string; color: string }
> = {
  EQUIFAX: {
    short: "EQ",
    name: "Equifax Information Services LLC",
    address: "P.O. Box 740256\nAtlanta, GA 30374",
    color: "#0F3D3E",
  },
  EXPERIAN: {
    short: "EX",
    name: "Experian",
    address: "P.O. Box 4500\nAllen, TX 75013",
    color: "#1B4332",
  },
  TRANSUNION: {
    short: "TU",
    name: "TransUnion LLC Consumer Dispute Center",
    address: "P.O. Box 2000\nChester, PA 19016",
    color: "#0F1B3D",
  },
};

export const MONITORING_PLATFORMS = [
  { key: "CREDIT_HERO_SCORE", label: "Credit Hero Score", short: "CH" },
  { key: "SMARTCREDIT", label: "SmartCredit", short: "S" },
  { key: "MYFREESCORENOW", label: "MyFreeScoreNow", short: "M" },
  { key: "IDENTITYIQ", label: "IdentityIQ", short: "I" },
] as const;

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  SUPERVISOR: "Supervisor",
  SPECIALIST: "Especialista de crédito",
  SALES: "Representante comercial",
  OPERATIONS: "Personal de operaciones",
  DISPUTER: "Especialista de crédito",
};
