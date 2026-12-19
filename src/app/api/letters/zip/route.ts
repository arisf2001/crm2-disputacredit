import { NextResponse } from "next/server";
import JSZip from "jszip";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readStoredFile } from "@/lib/storage";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  if (!clientId) {
    return NextResponse.json({ error: "Falta clientId" }, { status: 400 });
  }

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: { letters: { orderBy: { createdAt: "desc" } } },
  });
  if (!client || client.letters.length === 0) {
    return NextResponse.json({ error: "No hay cartas para descargar" }, { status: 404 });
  }

  const zip = new JSZip();
  const usedNames = new Set<string>();
  for (const l of client.letters) {
    if (!l.pdfPath) continue;
    try {
      const buf = await readStoredFile(l.pdfPath);
      let name = l.title.endsWith(".pdf") ? l.title : `${l.title}.pdf`;
      let idx = 2;
      while (usedNames.has(name)) {
        name = name.replace(/\.pdf$/i, `_${idx++}.pdf`);
      }
      usedNames.add(name);
      zip.file(name, buf);
    } catch {
      // skip missing
    }
  }

  const zipBuf = await zip.generateAsync({ type: "nodebuffer" });
  const safeName = client.fullName.replace(/[^a-zA-Z0-9_-]/g, "_");
  return new NextResponse(new Uint8Array(zipBuf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="cartas_${safeName}_R${client.currentRound}.zip"`,
    },
  });
}
