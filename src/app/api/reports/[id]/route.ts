import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile } from "@/lib/storage";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;

  const report = await prisma.creditReport.findUnique({ where: { id } });
  if (report) {
    await deleteStoredFile(report.filePath);
    await prisma.creditReport.delete({ where: { id } });
  }
  return NextResponse.json({ ok: true });
}
