import { NextResponse } from "next/server";
import { getCurrentAuth, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const config = await prisma.agencyConfig.findUnique({ where: { id: "default" } });
  return NextResponse.json({
    config: {
      agencyName: config?.agencyName || "DISPUTA CREDIT",
      brandSubtitle: config?.brandSubtitle || "SISTEMA DE REPARACIÓN DE CRÉDITO",
      welcomeVideoUrl: config?.welcomeVideoUrl || "",
      openaiModel: config?.openaiModel || "gpt-4o-mini",
      hasOpenaiKey: Boolean(config?.openaiApiKey || process.env.OPENAI_API_KEY),
      hasLetterstream: Boolean(
        (config?.letterstreamApiId && config?.letterstreamApiKey) ||
          (process.env.LETTERSTREAM_API_ID && process.env.LETTERSTREAM_API_KEY)
      ),
      letterstreamApiId: config?.letterstreamApiId || "",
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

  const fields = [
    "agencyName",
    "brandSubtitle",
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
  for (const f of fields) {
    if (body[f] !== undefined) data[f] = String(body[f]).trim();
  }
  if (body.mailCostPerLetter !== undefined) {
    data.mailCostPerLetter = Number(body.mailCostPerLetter) || 1.8;
  }
  if (body.smtpPort !== undefined) {
    data.smtpPort = Number(body.smtpPort) || 587;
  }
  if (body.openaiApiKey && String(body.openaiApiKey).trim().length > 5) {
    data.openaiApiKey = String(body.openaiApiKey).trim();
  }
  if (body.letterstreamApiKey && String(body.letterstreamApiKey).trim().length > 3) {
    data.letterstreamApiKey = String(body.letterstreamApiKey).trim();
  }
  if (body.smtpPass && String(body.smtpPass).trim().length > 2) {
    data.smtpPass = String(body.smtpPass).trim();
  }

  if (Object.keys(data).length > 0) {
    await prisma.agencyConfig.upsert({
      where: { id: "default" },
      update: data,
      create: { id: "default", ...data },
    });
  }

  // Optional own profile update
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
