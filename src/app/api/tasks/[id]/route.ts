import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAuth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const history = (() => {
    try {
      return JSON.parse(existing.historyJson || "[]");
    } catch {
      return [];
    }
  })();

  const data: Record<string, unknown> = {};
  if (typeof body.status === "string") {
    data.status = body.status;
    if (body.status === "DONE") data.completedAt = new Date();
    history.push({ at: new Date().toISOString(), by: auth.employee.name, event: `STATUS:${body.status}` });
  }
  if (body.assigneeId !== undefined) data.assigneeId = body.assigneeId || null;
  if (body.dueDate) data.dueDate = new Date(body.dueDate);
  if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim();
  data.historyJson = JSON.stringify(history);

  const task = await prisma.task.update({
    where: { id },
    data,
    include: {
      client: { select: { id: true, fullName: true } },
      assignee: { select: { id: true, name: true } },
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: task.clientId,
    action: "TASK_UPDATED",
    entityType: "Task",
    entityId: task.id,
    summary: `Tarea "${task.title}" → ${task.status}`,
  });

  return NextResponse.json({ task });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await ctx.params;
  await prisma.task.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
