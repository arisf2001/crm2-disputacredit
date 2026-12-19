import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const data: Record<string, unknown> = {};
  if (body.selected !== undefined) data.selected = Boolean(body.selected);
  if (body.isDisputable !== undefined) data.isDisputable = Boolean(body.isDisputable);
  if (body.templateType !== undefined) data.templateType = String(body.templateType);
  if (body.reason !== undefined) data.reason = String(body.reason);
  if (body.instruction !== undefined) data.instruction = String(body.instruction);

  const item = await prisma.negativeItem.update({ where: { id }, data });
  return NextResponse.json({ item });
}
