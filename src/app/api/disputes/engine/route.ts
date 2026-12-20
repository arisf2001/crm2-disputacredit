import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { runDisputeEngine } from "@/lib/dispute-engine-runner";

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "disputes")) {
    return NextResponse.json({ error: "Sin permiso para ejecutar el motor de disputa" }, { status: 403 });
  }

  const raw = await req.json().catch(() => ({}));
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const clientId = String(body.clientId || "");
  if (!clientId) return NextResponse.json({ error: "Falta clientId" }, { status: 400 });

  const mode = String(body.mode || "PLAN").toUpperCase() === "CREATE" ? "CREATE" : "PLAN";
  const options = {
    groupingMode: body.groupingMode ? String(body.groupingMode) : undefined,
    attachedDocTypes: Array.isArray(body.attachedDocTypes)
      ? body.attachedDocTypes.map((x: unknown) => String(x))
      : undefined,
    includeFurnisher: typeof body.includeFurnisher === "boolean" ? body.includeFurnisher : undefined,
    includeDebtCollector:
      typeof body.includeDebtCollector === "boolean" ? body.includeDebtCollector : undefined,
    includeRegulator:
      typeof body.includeRegulator === "boolean" ? body.includeRegulator : undefined,
    force: body.force === true,
  };

  try {
    const result = await runDisputeEngine({
      clientId,
      mode,
      options,
      actor: { id: auth.employee.id, name: auth.employee.name, email: auth.employee.email },
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Dispute engine error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo ejecutar el motor de disputa." },
      { status: 500 }
    );
  }
}
