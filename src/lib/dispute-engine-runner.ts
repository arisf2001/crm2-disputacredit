import { prisma } from "./prisma";
import { generateDisputeLetterPdf } from "./pdf-generator";
import { createNotification, ensureTask, logAudit } from "./audit";
import {
  buildDisputePlan,
  type DisputeEngineClient,
  type DisputeEngineDoc,
  type DisputeEngineItem,
  type DisputeEngineOptions,
  type DisputeEngineTemplate,
  type DisputePlan,
} from "./dispute-engine";

export interface DisputeEngineActor {
  id: string;
  name: string;
  email?: string | null;
}

export interface DisputeEngineRunResult {
  plan: DisputePlan;
  createdLetters: Array<{ id: string; title: string; blocked: boolean }>;
  blockedLetters: Array<{ title: string; reasons: string[] }>;
  tasksCreated: number;
}

export async function runDisputeEngine(opts: {
  clientId: string;
  mode: "PLAN" | "CREATE";
  options?: DisputeEngineOptions;
  actor: DisputeEngineActor;
}): Promise<DisputeEngineRunResult> {
  const client = await prisma.client.findUnique({
    where: { id: opts.clientId },
    include: {
      documents: true,
      items: { orderBy: { createdAt: "asc" } },
      reports: { orderBy: { createdAt: "desc" }, take: 1 },
      responses: { orderBy: { receivedAt: "desc" }, take: 30 },
    },
  });

  if (!client) throw new Error("Cliente no encontrado");

  const templates = await prisma.letterTemplate.findMany({
    where: { isActive: true },
    select: {
      code: true,
      name: true,
      category: true,
      subcategory: true,
      targetEntity: true,
      round: true,
      bodyText: true,
    },
  });

  const engineClient: DisputeEngineClient = {
    id: client.id,
    fullName: client.fullName,
    address: client.address,
    apartment: client.apartment,
    city: client.city,
    state: client.state,
    zip: client.zip,
    ssnLast4: client.ssnLast4,
    dob: client.dob,
    currentRound: client.currentRound,
    lastRoundFinishedAt: client.lastRoundFinishedAt,
    documents: client.documents.map(
      (d): DisputeEngineDoc => ({
        id: d.id,
        type: d.type,
        fileName: d.fileName,
        mimeType: d.mimeType,
        filePath: d.filePath,
      })
    ),
    items: client.items.map(
      (i): DisputeEngineItem => ({
        id: i.id,
        reportId: i.reportId,
        clientId: i.clientId,
        bureau: i.bureau,
        creditorName: i.creditorName,
        creditorAddress: i.creditorAddress,
        accountNumber: i.accountNumber,
        category: i.category,
        accountType: i.accountType,
        statusText: i.statusText,
        balance: i.balance,
        pastDue: i.pastDue,
        dateOpened: i.dateOpened,
        dateClosed: i.dateClosed,
        dofd: i.dofd,
        dla: i.dla,
        lastPaymentDate: i.lastPaymentDate,
        lastReported: i.lastReported,
        lastVerified: i.lastVerified,
        complianceNotes: i.complianceNotes,
        reason: i.reason,
        instruction: i.instruction,
        isDisputable: i.isDisputable,
        selected: i.selected,
        approvalStatus: i.approvalStatus,
        targetEntity: i.targetEntity,
        templateType: i.templateType,
        round: i.round,
      })
    ),
    responses: client.responses.map((r) => ({
      round: r.round,
      bureau: r.bureau,
      outcome: r.outcome,
      notes: r.notes,
      receivedAt: r.receivedAt.toISOString(),
    })),
  };

  const engineTemplates: DisputeEngineTemplate[] = templates.map((t) => ({
    code: t.code,
    name: t.name,
    category: t.category,
    subcategory: t.subcategory,
    targetEntity: t.targetEntity,
    round: t.round,
    bodyText: t.bodyText,
  }));

  const plan = buildDisputePlan({
    client: engineClient,
    templates: engineTemplates,
    options: opts.options,
  });

  if (opts.mode === "PLAN") {
    return { plan, createdLetters: [], blockedLetters: [], tasksCreated: 0 };
  }

  const docs = opts.options?.attachedDocTypes
    ? engineClient.documents.filter((d) => opts.options!.attachedDocTypes!.includes(d.type))
    : engineClient.documents;
  const pdfDocs = docs.map((d) => ({
    type: d.type,
    fileName: d.fileName,
    mimeType: d.mimeType || "application/octet-stream",
    filePath: d.filePath || "",
  }));

  const latestReportId = client.reports[0]?.id || null;
  const createdLetters: DisputeEngineRunResult["createdLetters"] = [];
  const blockedLetters: DisputeEngineRunResult["blockedLetters"] = [];

  for (const letter of plan.letters) {
    if (letter.blocked && !opts.options?.force) {
      blockedLetters.push({ title: letter.title, reasons: letter.blockReasons });
      continue;
    }

    const pdf = await generateDisputeLetterPdf({
      title: letter.title,
      bodyText: letter.bodyText,
      documents: pdfDocs,
    });

    const created = await prisma.disputeLetter.create({
      data: {
        clientId: client.id,
        reportId:
          engineClient.items.find((i) => i.id === letter.itemIds[0])?.reportId ||
          latestReportId,
        round: plan.round,
        title: letter.title,
        recipientType: letter.recipientType,
        recipientName: letter.recipientName,
        recipientAddress: letter.recipientAddress,
        bureau: letter.bureau,
        templateUsed: letter.templateCode,
        itemIdsJson: JSON.stringify(letter.itemIds),
        bodyText: letter.bodyText,
        pdfPath: pdf.relPath,
        pageCount: pdf.pageCount,
        includesDocs: docs.length > 0,
        attachedDocTypes: opts.options?.attachedDocTypes
          ? JSON.stringify(opts.options.attachedDocTypes)
          : null,
        groupingMode: (opts.options?.groupingMode || "AUTO").toUpperCase(),
        qualityReportJson: JSON.stringify(letter.quality),
        approvalStatus: "DRAFT",
      },
    });

    createdLetters.push({ id: created.id, title: created.title, blocked: letter.blocked });
  }

  let tasksCreated = 0;
  if (plan.missingInfo.length > 0) {
    const due = new Date();
    due.setDate(due.getDate() + 2);
    const task = await ensureTask({
      dedupeKey: `dispute-engine-docs:${client.id}:r${plan.round}`,
      clientId: client.id,
      assigneeId: client.assignedToId || opts.actor.id,
      type: "DOCS_REVIEW",
      title: `Completar expediente para motor de disputa — ${client.fullName}`,
      description: plan.missingInfo.join(" · ").slice(0, 900),
      dueDate: due,
    });
    if (task) tasksCreated++;
  }

  if (createdLetters.length > 0) {
    const nextRoundDue = new Date(plan.nextRoundDueAt);
    const task = await ensureTask({
      dedupeKey: `dispute-engine-next-round:${client.id}:r${plan.round}`,
      clientId: client.id,
      assigneeId: client.assignedToId || opts.actor.id,
      type: "NEXT_ROUND",
      title: `Revisar respuestas y preparar Ronda ${plan.round + 1} — ${client.fullName}`,
      description: "El motor de disputa generó cartas en borrador. Revisar, aprobar, enviar y dar seguimiento a 30 días.",
      dueDate: nextRoundDue,
    });
    if (task) tasksCreated++;

    await prisma.client.update({
      where: { id: client.id },
      data: {
        status: "IN_ROUND",
        nextRoundDueAt: nextRoundDue,
      },
    });
  }

  if (createdLetters.length > 0 || blockedLetters.length > 0) {
    await logAudit({
      actorId: opts.actor.id,
      actorName: opts.actor.name,
      clientId: client.id,
      action: "DISPUTE_ENGINE_RUN",
      entityType: "Client",
      entityId: client.id,
      summary: `Motor de disputa R${plan.round}: ${createdLetters.length} carta(s) creada(s), ${blockedLetters.length} bloqueada(s), ${plan.skipped.length} partida(s) omitida(s)`,
      metadata: {
        stats: plan.stats,
        missingInfo: plan.missingInfo,
        blocked: blockedLetters,
      },
    });

    await createNotification({
      recipientId: client.assignedToId,
      eventType: "DISPUTE_ENGINE_COMPLETED",
      title: `Motor de disputa R${plan.round} — ${client.fullName}`,
      body: `${createdLetters.length} carta(s) en borrador · ${blockedLetters.length} bloqueada(s) · ${plan.skipped.length} omitida(s).`,
      entityType: "Client",
      entityId: client.id,
    });
  }

  return { plan, createdLetters, blockedLetters, tasksCreated };
}
