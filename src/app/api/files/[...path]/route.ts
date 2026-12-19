import { NextResponse } from "next/server";
import path from "path";
import { getCurrentAuth } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";
import { hasPermission } from "@/lib/permissions";

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

export async function GET(
  req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { path: segments } = await context.params;
  const relPath = segments.join("/");
  if (
    (relPath.startsWith("client-docs/") || relPath.startsWith("bureau-responses/")) &&
    !hasPermission(auth.employee, "sensitive_docs")
  ) {
    return NextResponse.json(
      { error: "Tu rol no tiene permiso para acceder a documentos de identidad o respuestas." },
      { status: 403 }
    );
  }
  const { searchParams } = new URL(req.url);
  const download = searchParams.get("download") === "1";

  try {
    const buf = await readStoredFile(relPath);
    const ext = path.extname(relPath).toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";
    const fileName = path.basename(relPath);

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return NextResponse.json({ error: "Archivo no encontrado" }, { status: 404 });
  }
}
