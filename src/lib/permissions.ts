export type RoleCode =
  | "ADMIN"
  | "SUPERVISOR"
  | "SPECIALIST"
  | "SALES"
  | "OPERATIONS";

export type ModuleKey =
  | "dashboard"
  | "clients"
  | "new_clients"
  | "prospects"
  | "sales"
  | "disputes"
  | "approve_disputes"
  | "responses"
  | "sensitive_docs"
  | "ssn_search"
  | "notifications"
  | "employees"
  | "templates"
  | "connection"
  | "audit_logs";

export const ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN: "Administrador",
  SUPERVISOR: "Supervisor",
  SPECIALIST: "Especialista de crédito",
  SALES: "Representante comercial",
  OPERATIONS: "Personal de operaciones",
};

const ALL_MODULES: ModuleKey[] = [
  "dashboard",
  "clients",
  "new_clients",
  "prospects",
  "sales",
  "disputes",
  "approve_disputes",
  "responses",
  "sensitive_docs",
  "ssn_search",
  "notifications",
  "employees",
  "templates",
  "connection",
  "audit_logs",
];

const DEFAULT_ROLE_PERMS: Record<RoleCode, ModuleKey[]> = {
  ADMIN: ALL_MODULES,
  SUPERVISOR: [
    "dashboard",
    "clients",
    "new_clients",
    "prospects",
    "sales",
    "disputes",
    "approve_disputes",
    "responses",
    "sensitive_docs",
    "ssn_search",
    "notifications",
    "employees",
    "templates",
    "audit_logs",
  ],
  SPECIALIST: [
    "dashboard",
    "clients",
    "new_clients",
    "disputes",
    "approve_disputes",
    "responses",
    "sensitive_docs",
    "ssn_search",
    "notifications",
    "templates",
  ],
  SALES: [
    "dashboard",
    "clients",
    "new_clients",
    "prospects",
    "sales",
    "notifications",
  ],
  OPERATIONS: [
    "dashboard",
    "clients",
    "new_clients",
    "disputes",
    "responses",
    "sensitive_docs",
    "notifications",
    "templates",
  ],
};

export function normalizeRole(role?: string | null): RoleCode {
  const up = (role || "SPECIALIST").toUpperCase();
  if (up === "ADMIN") return "ADMIN";
  if (up === "SUPERVISOR") return "SUPERVISOR";
  if (up === "SALES" || up === "VENDEDOR") return "SALES";
  if (up === "OPERATIONS" || up === "OPERACIONES") return "OPERATIONS";
  return "SPECIALIST"; // maps legacy DISPUTER -> SPECIALIST
}

export function getEffectivePermissions(employee: {
  role?: string | null;
  permissionsJson?: string | null;
}): Set<ModuleKey> {
  const role = normalizeRole(employee.role);
  const base = new Set<ModuleKey>(DEFAULT_ROLE_PERMS[role] || DEFAULT_ROLE_PERMS.SPECIALIST);
  if (employee.permissionsJson) {
    try {
      const parsed = JSON.parse(employee.permissionsJson) as Record<string, boolean>;
      for (const [k, v] of Object.entries(parsed)) {
        if (ALL_MODULES.includes(k as ModuleKey)) {
          if (v) base.add(k as ModuleKey);
          else base.delete(k as ModuleKey);
        }
      }
    } catch {
      // ignore invalid json
    }
  }
  // Seguridad estricta: SALES nunca recibe acceso automático a SSN o docs sensibles salvo override explícito
  if (role === "ADMIN") {
    for (const m of ALL_MODULES) base.add(m);
  }
  return base;
}

export function hasPermission(
  employee: { role?: string | null; permissionsJson?: string | null },
  perm: ModuleKey
): boolean {
  return getEffectivePermissions(employee).has(perm);
}

export function maskSsnForRole(
  ssnLast4: string | null | undefined,
  employee: { role?: string | null; permissionsJson?: string | null }
): string | null {
  if (!ssnLast4) return null;
  if (hasPermission(employee, "ssn_search") || hasPermission(employee, "sensitive_docs")) {
    return ssnLast4;
  }
  return "••••";
}
