import { NextResponse } from "next/server";
import { getCurrentAuth, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecretField, maskSecretField } from "@/lib/crypto-config";
import { hasPermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const config = await prisma.agencyConfig.findUnique({ where: { id: "default" } });
  return NextResponse.json({
    config: {
      agencyName: config?.agencyName || "DISPUTA CREDIT",
      brandSubtitle: config?.brandSubtitle || "SISTEMA DE REPARACIÓN DE CRÉDITO",
      logoPath: config?.logoPath || "",
      agencyAddress: config?.agencyAddress || "",
      agencyPhone: config?.agencyPhone || "",
      agencyEmail: config?.agencyEmail || "",
      welcomeVideoUrl: config?.welcomeVideoUrl || "",
      openaiModel: config?.openaiModel || "gpt-4o-mini",
      hasOpenaiKey: Boolean(config?.openaiApiKey || process.env.OPENAI_API_KEY),
      openaiKeyMasked: maskSecretField(config?.openaiApiKey),
      hasLetterstream: Boolean(
        (config?.letterstreamApiId && config?.letterstreamApiKey) ||
          (process.env.LETTERSTREAM_API_ID && process.env.LETTERSTREAM_API_KEY)
      ),
      letterstreamApiId: config?.letterstreamApiId || "",
      letterstreamKeyMasked: maskSecretField(config?.letterstreamApiKey),
      mailCostPerLetter: config?.mailCostPerLetter ?? 1.8,
      smtpHost: config?.smtpHost || "smtp.ionos.com",
      smtpPort: config?.smtpPort ?? 587,
      smtpUser: config?.smtpUser || "",
      smtpFrom: config?.smtpFrom || "",
      hasSmtpPass: Boolean(config?.smtpPass || process.env.IONOS_SMTP_PASS),
      affCreditHero: config?.affCreditHero || "",
      affSmartCredit: config?.affSmartCredit || "",
      affMyFreeScoreNow: config?.affMyFreeScoreNow || "",
      affIdentityIQ: config?.affIdentityIQ || "",
    },
  });
}

export async function PATCH(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  const agencyFields = [
    "agencyName",
    "brandSubtitle",
    "logoPath",
    "agencyAddress",
    "agencyPhone",
    "agencyEmail",
    "welcomeVideoUrl",
    "openaiModel",
    "letterstreamApiId",
    "smtpHost",
    "smtpUser",
    "smtpFrom",
    "affCreditHero",
    "affSmartCredit",
    "affMyFreeScoreNow",
    "affIdentityIQ",
  ];
  for (const f of agencyFields) {
    if (body[f] !== undefined) data[f] = String(body[f]).trim();
  }
  if (body.mailCostPerLetter !== undefined) {
    data.mailCostPerLetter = Number(body.mailCostPerLetter) || 1.8;
  }
  if (body.smtpPort !== undefined) {
    data.smtpPort = Number(body.smtpPort) || 587;
  }
  if (body.openaiApiKey && String(body.openaiApiKey).trim().length > 5) {
    data.openaiApiKey = encryptSecretField(String(body.openaiApiKey));
  }
  if (body.letterstreamApiKey && String(body.letterstreamApiKey).trim().length > 3) {
    data.letterstreamApiKey = encryptSecretField(String(body.letterstreamApiKey));
  }
  if (body.smtpPass && String(body.smtpPass).trim().length > 2) {
    data.smtpPass = encryptSecretField(String(body.smtpPass));
  }

  if (Object.keys(data).length > 0) {
    if (!hasPermission(auth.employee, "connection")) {
      return NextResponse.json(
        { error: "No tienes permiso para modificar la configuración de agencia o integraciones." },
        { status: 403 }
      );
    }
    await prisma.agencyConfig.upsert({
      where: { id: "default" },
      update: data,
      create: { id: "default", ...data },
    });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      action: "CONFIG_UPDATED",
      entityType: "AgencyConfig",
      entityId: "default",
      summary: `Configuración actualizada (${Object.keys(data).filter((k) => !k.toLowerCase().includes("key") && !k.toLowerCase().includes("pass")).join(", ") || "credenciales cifradas"})`,
    });
  }

  if (body.profileName || (body.newPassword && String(body.newPassword).length >= 6)) {
    const empData: Record<string, unknown> = {};
    if (body.profileName) empData.name = String(body.profileName).trim();
    if (body.newPassword && String(body.newPassword).length >= 6) {
      empData.passwordHash = await hashPassword(String(body.newPassword));
    }
    await prisma.employee.update({
      where: { id: auth.employee.id },
      data: empData,
    });
  }

  return NextResponse.json({ ok: true });
}
