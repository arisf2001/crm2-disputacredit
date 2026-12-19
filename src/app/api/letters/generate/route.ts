import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BUREAU_INFO } from "@/lib/format";
import { generateDisputeLetterPdf } from "@/lib/pdf-generator";
import { hasPermission } from "@/lib/permissions";
import { logAudit, createNotification } from "@/lib/audit";
import { resolveActiveTemplateCode } from "@/lib/template-resolver";
import { buildPrecisionLetterFields } from "@/lib/letter-facts";
import { evaluateAndBuildDisputeWithAI, validateDisputeQuality, type DisputeQualityReport } from "@/lib/ai-dispute-engine";
import { decryptSecretField } from "@/lib/crypto-config";

function formatClientAddress(c: {
  address?: string | null;
  apartment?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}): string {
  const line1 = [c.address, c.apartment].filter(Boolean).join(" ");
  const line2 = [
    c.city,
    [c.state, c.zip].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  return [line1, line2].filter(Boolean).join("\n") || "Address on file";
}

function renderTemplate(
  tpl: string,
  vars: Record<string, string>
): string {
  let out = tpl;
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{{${k}}}`).join(v);
  }
  return out;
}

export async function POST(req: Request) {
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!hasPermission(auth.employee, "disputes")) {
    return NextResponse.json({ error: "Sin permiso para generar cartas" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const groupingMode = String(body.groupingMode || "AUTO").toUpperCase();
  const useAiEngine = Boolean(body.useAiEngine);
  const attachedDocTypes: string[] | null = Array.isArray(body.attachedDocTypes)
    ? body.attachedDocTypes.map((x: unknown) => String(x))
    : null;
  if (!clientId) {
    return NextResponse.json({ error: "Falta clientId" }, { status: 400 });
  }

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      documents: true,
      items: {
        where: { isDisputable: true, selected: true },
        orderBy: { createdAt: "asc" },
      },
      reports: { orderBy: { createdAt: "desc" }, take: 1 },
      responses: { orderBy: { receivedAt: "desc" }, take: 20 },
    },
  });

  if (!client) {
    return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  }
  if (client.items.length === 0) {
    return NextResponse.json(
      { error: "No hay partidas disputables seleccionadas para generar cartas." },
      { status: 400 }
    );
  }

  const [templates, agencyConfig] = await Promise.all([
    prisma.letterTemplate.findMany({ where: { isActive: true } }),
    prisma.agencyConfig.findFirst(),
  ]);
  const openaiApiKey = agencyConfig?.openaiApiKey ? decryptSecretField(agencyConfig.openaiApiKey) : null;
  const openaiModel = agencyConfig?.openaiModel || "gpt-6.3-astra";
  const priorResponses = (client.responses || []).map((r) => ({
    round: r.round,
    bureau: r.bureau,
    outcome: r.outcome,
    notes: r.notes,
    receivedAt: r.receivedAt.toISOString(),
  }));
  if (templates.length === 0) {
    return NextResponse.json(
      { error: "No hay plantillas activas en la biblioteca. Agrega al menos una plantilla." },
      { status: 400 }
    );
  }
  const tplMap = new Map(templates.map((t) => [t.code, t.bodyText]));
  const availableCodes = new Set(templates.map((t) => t.code));
  const round = client.currentRound || 1;
  const latestReportId = client.reports[0]?.id || null;
  const todayStr = new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const clientAddr = formatClientAddress(client);

  const docs = client.documents
    .filter((d) => !attachedDocTypes || attachedDocTypes.includes(d.type))
    .map((d) => ({
      type: d.type,
      fileName: d.fileName,
      mimeType: d.mimeType,
      filePath: d.filePath,
    }));

  const specs: Array<{
    title: string;
    recipientType: "BUREAU" | "CREDITOR";
    recipientName: string;
    recipientAddress: string;
    bureau?: string;
    templateUsed: string;
    itemIds: string[];
    bodyText: string;
    qualityReport?: DisputeQualityReport | null;
  }> = [];

  // 1. Update Letters ONLY if UPDATE_LETTER template still exists in library
  const updateTpl = tplMap.get("UPDATE_LETTER");
  const involvedBureaus = Array.from(new Set(client.items.map((i) => i.bureau)));
  if (updateTpl) {
    for (const b of involvedBureaus) {
      const bInfo = BUREAU_INFO[b];
      if (!bInfo) continue;
      const bureauLabel =
        b === "EQUIFAX" ? "Equifax" : b === "EXPERIAN" ? "Experian" : "TransUnion";
      specs.push({
        title: `UPDATE LETTER ${bureauLabel}.pdf`,
        recipientType: "BUREAU",
        recipientName: bInfo.name,
        recipientAddress: bInfo.address,
        bureau: b,
        templateUsed: "UPDATE_LETTER",
        itemIds: [],
        bodyText: renderTemplate(updateTpl, {
          CLIENT_NAME: client.fullName.toUpperCase(),
          CLIENT_ADDRESS: clientAddr.toUpperCase(),
          CLIENT_SSN4: client.ssnLast4 || "XXXX",
          CLIENT_DOB: client.dob || "On file",
          RECIPIENT_NAME: bInfo.name.toUpperCase(),
          RECIPIENT_ADDRESS: bInfo.address.toUpperCase(),
          BUREAU_NAME: bInfo.name.toUpperCase(),
          BUREAU_ADDRESS: bInfo.address.toUpperCase(),
          DATE: todayStr,
          ACCOUNTS_LIST: "Personal Information Update",
          REASON: "Remove outdated names, addresses, and inaccurate identifiers.",
          INSTRUCTION: "Update file to reflect only current legal name and address.",
        }),
      });
    }
  }

  // 2. Group items using ONLY active templates (auto-resolving any deleted templateType)
  const bureauGroups = new Map<string, typeof client.items>();
  const creditorGroups = new Map<string, typeof client.items>();

  for (const item of client.items) {
    const activeTpl =
      resolveActiveTemplateCode(item.templateType, item.category, round, availableCodes) ||
      Array.from(availableCodes)[0];
    const effectiveItem = { ...item, templateType: activeTpl };

    if (groupingMode === "BY_ACCOUNT") {
      const key = `${effectiveItem.bureau}::${activeTpl}::${effectiveItem.id}`;
      bureauGroups.set(key, [effectiveItem]);
    } else if (groupingMode === "BY_BUREAU") {
      const bureauTpl =
        resolveActiveTemplateCode(activeTpl, effectiveItem.category, round, availableCodes) || activeTpl;
      const key = `${effectiveItem.bureau}::${bureauTpl}`;
      bureauGroups.set(key, [...(bureauGroups.get(key) || []), effectiveItem]);
    } else if (groupingMode === "BY_TYPE") {
      const key = `${effectiveItem.bureau}::${activeTpl}`;
      bureauGroups.set(key, [...(bureauGroups.get(key) || []), effectiveItem]);
    } else if (groupingMode === "BY_CREDITOR") {
      const normCred = effectiveItem.creditorName.trim().toUpperCase();
      creditorGroups.set(normCred, [...(creditorGroups.get(normCred) || []), effectiveItem]);
    } else if (groupingMode === "BY_ROUND") {
      const key = `${effectiveItem.bureau}::${activeTpl}`;
      bureauGroups.set(key, [...(bureauGroups.get(key) || []), effectiveItem]);
    } else if (
      activeTpl.startsWith("MASTER_") ||
      (activeTpl.startsWith("PRO_") &&
        !activeTpl.startsWith("PRO_FURN_") &&
        !activeTpl.startsWith("PRO_DC_") &&
        activeTpl !== "PRO_E07_DC" &&
        activeTpl !== "PRO_F06_FURN") ||
      effectiveItem.category === "HARD_INQUIRY" ||
      effectiveItem.category === "LATE_PAYMENT" ||
      effectiveItem.category === "PERSONAL_INFO"
    ) {
      const key = `${effectiveItem.bureau}::${activeTpl}`;
      bureauGroups.set(key, [...(bureauGroups.get(key) || []), effectiveItem]);
    } else {
      const normCred = effectiveItem.creditorName.trim().toUpperCase();
      creditorGroups.set(normCred, [...(creditorGroups.get(normCred) || []), effectiveItem]);
    }
  }

  for (const [key, groupItems] of bureauGroups.entries()) {
    const [bureau, tplCode] = key.split("::");
    const bInfo = BUREAU_INFO[bureau];
    if (!bInfo) continue;
    const bureauLabel =
      bureau === "EQUIFAX"
        ? "Equifax"
        : bureau === "EXPERIAN"
          ? "Experian"
          : "TransUnion";
    const resolvedCode =
      resolveActiveTemplateCode(tplCode, groupItems[0]?.category || "OTHER", round, availableCodes) ||
      Array.from(availableCodes)[0];
    const tplBody = tplMap.get(resolvedCode) || "";
    const accountsList = groupItems
      .map(
        (it) =>
          `- ${it.creditorName}${it.accountNumber ? ` (Acct: ${it.accountNumber})` : ""}${it.balance ? ` · Balance: ${it.balance}` : ""}`
      )
      .join("\n");
    const prefix =
      tplCode === "INQUIRIES_R1"
        ? "INQUIRIES"
        : tplCode === "LATEPAYMENT_R1"
          ? "LATE PAYMENT"
          : tplCode;

    const prevDisputeStr = client.lastRoundFinishedAt
      ? new Date(client.lastRoundFinishedAt).toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : null;

    const docList = client.documents.map((d) => ({ type: d.type, fileName: d.fileName }));
    let finalCode = resolvedCode;
    let finalBody = "";
    let qualityReport: DisputeQualityReport | null = null;

    if (useAiEngine && openaiApiKey) {
      const aiRes = await evaluateAndBuildDisputeWithAI({
        apiKey: openaiApiKey,
        model: openaiModel,
        bureau,
        targetEntity: "CRA",
        round,
        groupItems,
        allClientItems: client.items,
        clientName: client.fullName,
        clientAddress: clientAddr,
        clientSsn4: client.ssnLast4 || "XXXX",
        clientDob: client.dob || "On file",
        todayStr,
        docs: docList,
        priorResponses,
        previousDisputeDate: prevDisputeStr,
        availableTemplates: templates,
        useOpenAI: true,
      });
      if (!aiRes.qualityReport.shouldDispute) {
        continue;
      }
      finalCode = aiRes.templateCode || resolvedCode;
      finalBody = aiRes.bodyText;
      qualityReport = aiRes.qualityReport;
    } else {
      finalBody = renderTemplate(
        tplBody,
        buildPrecisionLetterFields({
          templateCode: resolvedCode,
          bureau,
          groupItems,
          allClientItems: client.items,
          clientName: client.fullName,
          clientAddress: clientAddr,
          clientSsn4: client.ssnLast4 || "XXXX",
          clientDob: client.dob || "On file",
          todayStr,
          docs: docList,
          previousDisputeDate: prevDisputeStr,
        })
      );
      const qc = validateDisputeQuality({
        letterText: finalBody,
        templateCode: resolvedCode,
        targetEntity: "CRA",
        round,
        items: groupItems,
        docs: docList,
        priorResponses,
      });
      qualityReport = {
        modelUsed: "DETERMINISTIC_PRECISION_ENGINE",
        shouldDispute: true,
        selectedTemplateCode: resolvedCode,
        targetEntity: "CRA",
        round,
        detectedIssues: groupItems.map((g) => `${g.creditorName}: ${g.category}`),
        applicableLaws: ["FCRA § 611 (15 U.S.C. § 1681i)"],
        supportingFacts: groupItems.map(
          (i) => `${i.creditorName} (${i.accountNumber || "N/A"}) on ${bureau}: Status=${i.statusText || "N/A"}, DLA=${i.dla || "N/A"}`
        ),
        supportingDocuments: docList.filter((d) => d.type !== "SIGNATURE").map((d) => `${d.type}: ${d.fileName}`),
        missingInfo: qc.missingInfo,
        violations: qc.violations,
        passed: qc.passed,
      };
    }

    specs.push({
      title: `${finalCode === "INQUIRIES_R1" ? "INQUIRIES" : finalCode} R${round} ${bureauLabel}.pdf`,
      recipientType: "BUREAU",
      recipientName: bInfo.name,
      recipientAddress: bInfo.address,
      bureau,
      templateUsed: finalCode,
      itemIds: groupItems.map((i) => i.id),
      bodyText: finalBody,
      qualityReport,
    });
  }

  for (const [credName, groupItems] of creditorGroups.entries()) {
    const tplCode =
      resolveActiveTemplateCode(
        groupItems[0]?.templateType,
        groupItems[0]?.category || "OTHER",
        round,
        availableCodes
      ) || Array.from(availableCodes)[0];
    const tplBody = tplMap.get(tplCode) || "";
    const firstAddr =
      groupItems.find((i) => i.creditorAddress)?.creditorAddress ||
      BUREAU_INFO[groupItems[0].bureau]?.address ||
      "Address on file";

    // Unique account numbers for this creditor
    const acctLines = Array.from(
      new Set(
        groupItems.map(
          (it) =>
            `- ${it.accountNumber || it.creditorName} (${BUREAU_INFO[it.bureau]?.short || it.bureau}${it.balance ? ` · ${it.balance}` : ""})`
        )
      )
    ).join("\n");

    const label = round >= 2 ? "PPL AGRESIVO" : "PPL R1";
    const safeCred = credName.replace(/[^A-Z0-9 ._-]/g, "").slice(0, 42);

    specs.push({
      title: `${label} ${safeCred}.pdf`,
      recipientType: "CREDITOR",
      recipientName: credName,
      recipientAddress: firstAddr,
      bureau: groupItems[0].bureau,
      templateUsed: tplCode,
      itemIds: groupItems.map((i) => i.id),
      bodyText: renderTemplate(tplBody, {
        CLIENT_NAME: client.fullName.toUpperCase(),
        CLIENT_ADDRESS: clientAddr.toUpperCase(),
        CLIENT_SSN4: client.ssnLast4 || "XXXX",
        CLIENT_DOB: client.dob || "On file",
        RECIPIENT_NAME: credName,
        RECIPIENT_ADDRESS: firstAddr.toUpperCase(),
        DATE: todayStr,
        ACCOUNTS_LIST: acctLines,
        REASON: groupItems[0]?.reason || "Unverified derogatory reporting",
        INSTRUCTION: groupItems[0]?.instruction || "Validate or delete permanently.",
      }),
    });
  }

  const created = [];
  for (const spec of specs) {
    const pdf = await generateDisputeLetterPdf({
      title: spec.title,
      bodyText: spec.bodyText,
      documents: docs,
    });
    const letter = await prisma.disputeLetter.create({
      data: {
        clientId: client.id,
        reportId: latestReportId,
        round,
        title: spec.title,
        recipientType: spec.recipientType,
        recipientName: spec.recipientName,
        recipientAddress: spec.recipientAddress,
        bureau: spec.bureau || null,
        templateUsed: spec.templateUsed,
        itemIdsJson: JSON.stringify(spec.itemIds),
        bodyText: spec.bodyText,
        pdfPath: pdf.relPath,
        pageCount: pdf.pageCount,
        includesDocs: docs.length > 0,
        attachedDocTypes: attachedDocTypes ? JSON.stringify(attachedDocTypes) : null,
        groupingMode,
        qualityReportJson: spec.qualityReport ? JSON.stringify(spec.qualityReport) : null,
        approvalStatus: "DRAFT",
      },
    });
    created.push(letter);
  }

  await logAudit({
    actorId: auth.employee.id,
    actorName: auth.employee.name,
    clientId: client.id,
    action: "LETTERS_GENERATED",
    entityType: "DisputeLetter",
    summary: `${created.length} carta(s) generada(s) en borrador (${groupingMode}) para ${client.fullName}`,
  });

  await createNotification({
    recipientId: client.assignedToId,
    eventType: "LETTER_PENDING_APPROVAL",
    title: `${created.length} carta(s) pendientes de aprobación`,
    body: `Cliente: ${client.fullName} (Ronda ${round}). Aprueba cada carta antes de enviarla.`,
    entityType: "Client",
    entityId: client.id,
  });

  return NextResponse.json({
    letters: created,
    count: created.length,
  });
}
