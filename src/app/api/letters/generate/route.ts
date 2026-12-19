import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BUREAU_INFO } from "@/lib/format";
import { generateDisputeLetterPdf } from "@/lib/pdf-generator";
import { hasPermission } from "@/lib/permissions";
import { logAudit, createNotification } from "@/lib/audit";
import { resolveActiveTemplateCode } from "@/lib/template-resolver";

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

  const templates = await prisma.letterTemplate.findMany();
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

    specs.push({
      title: `${prefix} R${round} ${bureauLabel}.pdf`,
      recipientType: "BUREAU",
      recipientName: bInfo.name,
      recipientAddress: bInfo.address,
      bureau,
      templateUsed: tplCode,
      itemIds: groupItems.map((i) => i.id),
      bodyText: renderTemplate(tplBody, {
        CLIENT_NAME: client.fullName.toUpperCase(),
        CLIENT_ADDRESS: clientAddr.toUpperCase(),
        CLIENT_SSN4: client.ssnLast4 || "XXXX",
        CLIENT_DOB: client.dob || "On file",
        RECIPIENT_NAME: bInfo.name.toUpperCase(),
        RECIPIENT_ADDRESS: bInfo.address.toUpperCase(),
        BUREAU_NAME: bInfo.name.toUpperCase(),
        BUREAU_ADDRESS: bInfo.address.toUpperCase(),
        DATE: todayStr,
        ACCOUNTS_LIST: accountsList,
        CREDITOR_NAME: groupItems[0]?.creditorName || "Furnisher",
        ACCOUNT_NUMBER_LAST4: (groupItems[0]?.accountNumber || "XXXX").slice(-4),
        REPORTED_INFORMATION:
          [
            groupItems[0]?.balance ? `Balance: ${groupItems[0].balance}` : "",
            groupItems[0]?.dofd ? `DOFD: ${groupItems[0].dofd}` : "",
            groupItems[0]?.dateOpened ? `Opened: ${groupItems[0].dateOpened}` : "",
          ]
            .filter(Boolean)
            .join(" | ") || "As reported on consumer credit file",
        CORRECT_INFORMATION:
          groupItems[0]?.instruction || "Accurate, verified account data or deletion if unverifiable",
        DISPUTE_REASON:
          groupItems[0]?.reason || "Inaccurate, incomplete, or unverifiable reporting",
        EVIDENCE_LIST:
          "Copy of government-issued photo ID, proof of current address, and Social Security verification enclosed.",
        PREVIOUS_DISPUTE_DATE:
          client.lastRoundFinishedAt
            ? new Date(client.lastRoundFinishedAt).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })
            : "Prior dispute on file",
        PREVIOUS_RESPONSE_DATE: "Per prior bureau notice",
        PREVIOUS_RESULT: "Verified without addressing specific factual discrepancies",
        NEW_EVIDENCE: "Supporting identification and account documentation enclosed.",
        REQUESTED_CORRECTION:
          groupItems[0]?.instruction || "Correct or delete inaccurate/unverifiable information.",
        REASON: groupItems[0]?.reason || "Inaccurate / unverifiable reporting",
        INSTRUCTION: groupItems[0]?.instruction || "Verify with documentation or delete.",
      }),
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
