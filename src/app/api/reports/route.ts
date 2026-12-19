import { NextResponse } from "next/server";
import { getCurrentAuth, encryptText } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const form = await req.formData();
  const clientId = String(form.get("clientId") || "").trim() || null;
  const prospectId = String(form.get("prospectId") || "").trim() || null;
  const platform = String(form.get("platform") || "CREDIT_HERO_SCORE").toUpperCase();
  const accountEmail = String(form.get("accountEmail") || "").trim() || null;
  const accountPassword = String(form.get("accountPassword") || "").trim();
  const reportDateRaw = String(form.get("reportDate") || "").trim();
  const file = form.get("file");

  if (!clientId && !prospectId) {
    return NextResponse.json(
      { error: "Debe indicar clientId o prospectId." },
      { status: 400 }
    );
  }
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Selecciona un reporte PDF o HTML." },
      { status: 400 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const saved = await saveUploadedFile("reports", file.name, buf);
  const reportDate = reportDateRaw ? new Date(reportDateRaw) : new Date();

  const report = await prisma.creditReport.create({
    data: {
      clientId,
      prospectId,
      platform,
      accountEmail,
      reportDate: Number.isNaN(reportDate.getTime()) ? new Date() : reportDate,
      fileName: file.name,
      filePath: saved.relPath,
      mimeType: file.type || "application/pdf",
      status: "UPLOADED",
      progress: 0,
    },
  });

  if (clientId) {
    const updateData: Record<string, unknown> = {
      monitoringPlatform: platform,
      status: "READY_FOR_ROUND",
    };
    if (accountEmail) updateData.monitoringEmail = accountEmail;
    if (accountPassword) updateData.monitoringPassEnc = encryptText(accountPassword);
    await prisma.client.update({ where: { id: clientId }, data: updateData });
  }

  return NextResponse.json({ report }, { status: 201 });
}
