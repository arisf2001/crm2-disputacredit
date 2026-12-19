import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, deleteStoredFile } from "@/lib/storage";
import { ensureSeeded } from "@/lib/seed";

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

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  const tpl = await prisma.letterTemplate.findUnique({ where: { id } });
  if (tpl && !tpl.isNative) {
    await deleteStoredFile(tpl.filePath);
    await prisma.letterTemplate.delete({ where: { id } });
  }
  return NextResponse.json({ ok: true });
}
