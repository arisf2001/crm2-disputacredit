import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, deleteStoredFile } from "@/lib/storage";
import { ensureSeeded, syncProDisputeLibrary } from "@/lib/seed";
import { normalizeRole } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";

export async function GET() {
  await ensureSeeded();
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const [letterTemplates, contractTemplates] = await Promise.all([
    prisma.letterTemplate.findMany({ orderBy: [{ round: "asc" }, { name: "asc" }] }),
    prisma.contractTemplate.findMany({ orderBy: { updatedAt: "desc" } }),
  ]);

  return NextResponse.json({ letterTemplates, contractTemplates });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const name = String(form.get("name") || "").trim();
    const round = Math.max(1, parseInt(String(form.get("round") || "1"), 10));
    const category = String(form.get("category") || "Personalizada").trim();
    const bodyText = String(form.get("bodyText") || "").trim();
    const file = form.get("file");

    if (!name) {
      return NextResponse.json({ error: "Nombre obligatorio" }, { status: 400 });
    }

    let fileName: string | null = null;
    let filePath: string | null = null;
    if (file instanceof File && file.size > 0) {
      const buf = Buffer.from(await file.arrayBuffer());
      const saved = await saveUploadedFile("templates", file.name, buf);
      fileName = file.name;
      filePath = saved.relPath;
    }

    const code = `CUSTOM_${Date.now()}`;
    const tpl = await prisma.letterTemplate.create({
      data: {
        name,
        code,
        round,
        category,
        isNative: false,
        fileName: fileName || `${name}.pdf`,
        filePath,
        bodyText:
          bodyText ||
          `{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\n\n{{RECIPIENT_NAME}}\n{{RECIPIENT_ADDRESS}}\n\n{{DATE}}\n\nRE: CREDIT DISPUTE\n\n{{ACCOUNTS_LIST}}\n\nSincerely,\n{{CLIENT_NAME}}`,
      },
    });
    return NextResponse.json({ template: tpl }, { status: 201 });
  }

  const body = await req.json().catch(() => ({}));
  if (body.action === "SYNC_PRO_LIBRARY") {
    if (normalizeRole(auth.employee.role) !== "ADMIN") {
      return NextResponse.json(
        { error: "Solo el administrador puede sincronizar la biblioteca profesional." },
        { status: 403 }
      );
    }
    const res = await syncProDisputeLibrary();
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      action: "PRO_TEMPLATE_LIBRARY_SYNCED",
      entityType: "LETTER_TEMPLATE",
      summary: `Biblioteca Profesional sincronizada (${res.synced} plantillas jurídicas).`,
    });
    return NextResponse.json({ ok: true, synced: res.synced });
  }

  if (body.kind === "CONTRACT") {
    const contract = await prisma.contractTemplate.create({
      data: {
        name: String(body.name || "Contrato personalizado"),
        bodyText: String(body.bodyText || ""),
        isActive: true,
      },
    });
    return NextResponse.json({ contract }, { status: 201 });
  }

  return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
}

export async function PATCH(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (body.kind === "CONTRACT" && body.id) {
    const contract = await prisma.contractTemplate.update({
      where: { id: String(body.id) },
      data: {
        name: body.name ? String(body.name) : undefined,
        bodyText: body.bodyText !== undefined ? String(body.bodyText) : undefined,
      },
    });
    return NextResponse.json({ contract });
  }

  if (body.id) {
    const tpl = await prisma.letterTemplate.update({
      where: { id: String(body.id) },
      data: {
        name: body.name ? String(body.name) : undefined,
        category: body.category ? String(body.category) : undefined,
        round: body.round ? Number(body.round) : undefined,
        bodyText: body.bodyText !== undefined ? String(body.bodyText) : undefined,
      },
    });
    return NextResponse.json({ template: tpl });
  }

  return NextResponse.json({ error: "Falta id" }, { status: 400 });
}

export async function DELETE(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Solo el administrador puede eliminar plantillas
  if (normalizeRole(auth.employee.role) !== "ADMIN") {
    return NextResponse.json(
      { error: "Solo el administrador tiene permiso para eliminar plantillas." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const kind = searchParams.get("kind") || "LETTER";
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  if (kind === "CONTRACT") {
    const c = await prisma.contractTemplate.findUnique({ where: { id } });
    if (!c) return NextResponse.json({ error: "Contrato no encontrado" }, { status: 404 });
    await prisma.contractTemplate.delete({ where: { id } });
    await logAudit({
      actorId: auth.employee.id,
      actorName: auth.employee.name,
      action: "CONTRACT_TEMPLATE_DELETED",
      entityType: "CONTRACT_TEMPLATE",
      entityId: id,
      summary: `Plantilla de contrato eliminada: ${c.name}`,
    });
    return NextResponse.json({ ok: true });
  }

  const tpl = await prisma.letterTemplate.findUnique({ where: { id } });
  if (!tpl) return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
  if (tpl.filePath) {
    await deleteStoredFile(tpl.filePath);
  }
  await prisma.letterTemplate.delete({ where: { id } });
  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    action: "LETTER_TEMPLATE_DELETED",
    entityType: "LETTER_TEMPLATE",
    entityId: id,
    summary: `Plantilla de carta eliminada: ${tpl.name} (${tpl.code})`,
  });
  return NextResponse.json({ ok: true });
}
