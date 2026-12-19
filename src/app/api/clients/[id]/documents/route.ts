import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, deleteStoredFile } from "@/lib/storage";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const form = await req.formData();
  const type = String(form.get("type") || "OTHER").toUpperCase();
  const file = form.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Archivo requerido" }, { status: 400 });
  }

  // Replace previous document of same type if standard slot
  if (["ID_FRONT", "SSN_CARD", "PROOF_OF_ADDRESS", "SIGNED_CONTRACT"].includes(type)) {
    const prev = await prisma.clientDocument.findMany({
      where: { clientId: id, type },
    });
    for (const p of prev) {
      await deleteStoredFile(p.filePath);
      await prisma.clientDocument.delete({ where: { id: p.id } });
    }
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const saved = await saveUploadedFile("client-docs", file.name, buf);
  const doc = await prisma.clientDocument.create({
    data: {
      clientId: id,
      type,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      fileSize: buf.length,
      filePath: saved.relPath,
    },
  });

  return NextResponse.json({ document: doc }, { status: 201 });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const docId = searchParams.get("docId");
  if (!docId) return NextResponse.json({ error: "Falta docId" }, { status: 400 });

  const doc = await prisma.clientDocument.findFirst({
    where: { id: docId, clientId: id },
  });
  if (doc) {
    await deleteStoredFile(doc.filePath);
    await prisma.clientDocument.delete({ where: { id: doc.id } });
  }
  return NextResponse.json({ ok: true });
}
