import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAuth } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function GET(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const clientId = searchParams.get("clientId");

  const where: Record<string, unknown> = {};
  if (status && status !== "ALL") where.status = status;
  if (clientId) where.clientId = clientId;

  const tasks = await prisma.task.findMany({
    where,
    include: {
      client: { select: { id: true, fullName: true } },
      assignee: { select: { id: true, name: true } },
    },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
    take: 150,
  });

  const now = new Date();
  const overdueCount = tasks.filter((t) => t.status !== "DONE" && t.dueDate < now).length;

  return NextResponse.json({ tasks, overdueCount });
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const title = String(body.title || "").trim();
  if (!title) {
    return NextResponse.json({ error: "El título de la tarea es obligatorio" }, { status: 400 });
  }
  const dueDate = body.dueDate ? new Date(body.dueDate) : new Date(Date.now() + 3 * 86400000);
  const task = await prisma.task.create({
    data: {
      title,
      description: body.description ? String(body.description) : null,
      type: body.type ? String(body.type) : "GENERAL",
      clientId: body.clientId || null,
      assigneeId: body.assigneeId || auth.employee.id,
      dueDate: Number.isNaN(dueDate.getTime()) ? new Date() : dueDate,
      status: "OPEN",
      historyJson: JSON.stringify([
        { at: new Date().toISOString(), by: auth.employee.name, event: "CREATED" },
      ]),
    },
    include: {
      client: { select: { id: true, fullName: true } },
      assignee: { select: { id: true, name: true } },
    },
  });

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: task.clientId,
    action: "TASK_CREATED",
    entityType: "Task",
    entityId: task.id,
    summary: `Tarea creada: ${task.title}`,
  });

  return NextResponse.json({ task }, { status: 201 });
}
