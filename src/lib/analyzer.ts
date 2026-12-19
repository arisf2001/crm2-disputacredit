import { extractText } from "unpdf";
import { readStoredFile } from "./storage";

export interface ExtractedNegativeItem {
  bureau: "EQUIFAX" | "EXPERIAN" | "TRANSUNION";
  creditorName: string;
  creditorAddress?: string;
  accountNumber?: string;
  category:
    | "HARD_INQUIRY"
    | "LATE_PAYMENT"
    | "COLLECTION"
    | "CHARGE_OFF"
    | "BANKRUPTCY"
    | "CLOSED_ACCOUNT"
    | "PUBLIC_RECORD"
    | "PERSONAL_INFO";
  accountType?: string;
  statusText?: string;
  balance?: string;
  dateOpened?: string;
  dofd?: string;
  dla?: string;
  lastPaymentDate?: string;
  complianceNotes?: string;
  isDisputable: boolean;
  nonDisputableReason?: string;
  templateType: string;
  reason: string;
  instruction: string;
}

export interface ReportAnalysisResult {
  engineMode: "DETERMINISTIC" | "DETERMINISTIC+AI_SUPERVISION";
  scores: {
    equifax?: number | null;
    experian?: number | null;
    transunion?: number | null;
  };
  openAccountCreditors: string[];
  inconsistencies: string[];
  items: ExtractedNegativeItem[];
  totalDetected: number;
  disputableCount: number;
  excludedCount: number;
  summaryNote: string;
}

export async function extractReportText(
  relPath: string,
  mimeType: string
): Promise<string> {
  const buf = await readStoredFile(relPath);
  if (
    mimeType.includes("html") ||
    relPath.toLowerCase().endsWith(".html") ||
    relPath.toLowerCase().endsWith(".htm")
  ) {
    const html = buf.toString("utf8");
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (mimeType.includes("text") || relPath.toLowerCase().endsWith(".txt")) {
    return buf.toString("utf8");
  }
  const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : String(text || "");
}

function pickDefaultTemplate(category: string, round: number): string {
  if (category === "HARD_INQUIRY") return "INQUIRIES_R1";
  if (category === "LATE_PAYMENT") return "LATEPAYMENT_R1";
  if (category === "PERSONAL_INFO") return "UPDATE_LETTER";
  if (round >= 2) return "PPL_AGRESIVO_R2";
  return "PPL_R1";
}

function defaultReasonAndInstruction(category: string, round: number): {
  reason: string;
  instruction: string;
} {
  switch (category) {
    case "HARD_INQUIRY":
      return {
        reason:
          "Unauthorized hard inquiry without permissible purpose under FCRA § 604 (15 U.S.C. § 1681b).",
        instruction:
          "Provide signed written authorization or delete this inquiry immediately.",
      };
    case "LATE_PAYMENT":
      return {
        reason:
          "Inaccurate late payment history reported without verifiable dates under FCRA § 611.",
        instruction:
          "Reinvestigate payment ledger or update status to Paid as Agreed / Never Late.",
      };
    case "BANKRUPTCY":
    case "PUBLIC_RECORD":
      return {
        reason:
          "Unverified public record entry; courts do not furnish directly to CRAs.",
        instruction:
          "Provide complete method of verification or permanently delete this public record.",
      };
    default:
      return {
        reason:
          round >= 2
            ? "Failure to validate alleged debt and continued reporting of unverified inaccurate fields under FCRA § 611 & FDCPA § 809."
            : "Account information, balance, dates, and status are inaccurate and unverified under FCRA § 611.",
        instruction:
          round >= 2
            ? "Permanent deletion demanded within 15 days due to non-validation."
            : "Verify every reported field with original documentation or delete permanently.",
      };
  }
}

function normalizeCreditor(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function buildComplianceNote(item: {
  category: string;
  dofd?: string;
  dla?: string;
  lastPaymentDate?: string;
  balance?: string;
}): string {
  const parts: string[] = [];
  if (item.category === "HARD_INQUIRY") {
    parts.push("Marco legal: FCRA § 604 (15 U.S.C. § 1681b, propósito permisible).");
  } else {
    parts.push("Marco legal: FCRA § 611 (reinvestigación) y § 623 (deber de exactitud del informante).");
  }
  if (!item.dofd && (item.category === "COLLECTION" || item.category === "CHARGE_OFF")) {
    parts.push("Nota técnica de formato Metro 2 (estándar de industria, no ley federal): DOFD ausente en texto extraído; verificar en reporte original.");
  }
  if (!item.dla && !item.lastPaymentDate && item.category !== "HARD_INQUIRY") {
    parts.push("Fuente documental: reporte importado (certeza media; validar DLA/último pago antes de aprobar).");
  } else {
    parts.push("Fuente documental: reporte importado (certeza alta).");
  }
  return parts.join(" ");
}

function detectCrossBureauInconsistencies(items: ExtractedNegativeItem[]): string[] {
  const byCreditor = new Map<string, ExtractedNegativeItem[]>();
  for (const it of items) {
    if (it.category === "HARD_INQUIRY") continue;
    const key = normalizeCreditor(it.creditorName);
    if (key.length < 3) continue;
    const arr = byCreditor.get(key) || [];
    arr.push(it);
    byCreditor.set(key, arr);
  }
  const notes: string[] = [];
  for (const [, arr] of byCreditor.entries()) {
    if (arr.length < 2) continue;
    const balances = new Set(arr.map((a) => a.balance).filter(Boolean));
    if (balances.size > 1) {
      notes.push(
        `Diferencia de balance entre burós en ${arr[0].creditorName}: ${Array.from(balances).join(" vs ")}`
      );
    }
    const dofds = new Set(arr.map((a) => a.dofd).filter(Boolean));
    if (dofds.size > 1) {
      notes.push(
        `Diferencia de DOFD entre burós en ${arr[0].creditorName}: ${Array.from(dofds).join(" vs ")}`
      );
    }
  }
  return notes;
}

function deterministicFallbackParse(
  rawText: string,
  round: number
): ReportAnalysisResult {
  const text = rawText.slice(0, 120000);
  const scores: ReportAnalysisResult["scores"] = {};
  const eqM = text.match(/Equifax[^\d]{0,40}(\b[3-8]\d{2}\b)/i);
  const exM = text.match(/Experian[^\d]{0,40}(\b[3-8]\d{2}\b)/i);
  const tuM = text.match(/TransUnion[^\d]{0,40}(\b[3-8]\d{2}\b)/i);
  if (eqM) scores.equifax = parseInt(eqM[1], 10);
  if (exM) scores.experian = parseInt(exM[1], 10);
  if (tuM) scores.transunion = parseInt(tuM[1], 10);

  const items: ExtractedNegativeItem[] = [];
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3);

  const seen = new Set<string>();
  for (let i = 0; i < lines.length && items.length < 50; i++) {
    const line = lines[i];
    const window = lines.slice(i, i + 6).join(" ");
    let category: ExtractedNegativeItem["category"] | null = null;
    if (/collection|cobranza/i.test(window)) category = "COLLECTION";
    else if (/charge[\s-]?off/i.test(window)) category = "CHARGE_OFF";
    else if (/bankruptcy|bancarrota/i.test(window)) category = "BANKRUPTCY";
    else if (/repossession/i.test(window)) category = "CLOSED_ACCOUNT";
    else if (/late\s*payment|30\s*days?\s*late|60\s*days?\s*late|90\s*days?\s*late/i.test(window))
      category = "LATE_PAYMENT";
    else if (/hard\s*inquir|inquiry/i.test(window)) category = "HARD_INQUIRY";

    if (!category) continue;
    const bureausFound: Array<"EQUIFAX" | "EXPERIAN" | "TRANSUNION"> = [];
    if (/equifax/i.test(window)) bureausFound.push("EQUIFAX");
    if (/experian/i.test(window)) bureausFound.push("EXPERIAN");
    if (/transunion/i.test(window)) bureausFound.push("TRANSUNION");
    if (bureausFound.length === 0) bureausFound.push("EQUIFAX");

    const creditor = line.replace(/[^A-Za-z0-9\s/&.-]/g, "").trim().slice(0, 50);
    if (creditor.length < 3) continue;
    // Skip report metadata / status / positive summary lines
    if (
      /^(year of birth|date of birth|equifax|experian|transunion|status|current|balance|past\s*due|account|personal|summary|credit\s*score|report\s*date|name|address|employer|payment\s*history|public\s*records|inquiries)/i.test(
        creditor
      )
    ) {
      continue;
    }
    // Skip clearly positive windows (Current / Paid / Open with PastDue 0 and no charge-off/collection)
    if (
      /current\s*\/\s*(paid|open)/i.test(window) &&
      /past\s*due\s*[:$]?\s*0\b/i.test(window) &&
      !/charge[\s-]?off|collection|30\s*days?\s*late|60\s*days?\s*late|90\s*days?\s*late|30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]/i.test(
        window
      )
    ) {
      continue;
    }

    const acctM = window.match(/(?:acct|account|#)\s*[:#]?\s*([A-Z0-9*X-]{4,20})/i);
    const balM = window.match(/\$[\d,]+(?:\.\d{2})?/);
    const openedM = window.match(/(?:date\s*opened|opened)\s*[:#]?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    const dofdM = window.match(/(?:dofd|first\s*delinquency)\s*[:#]?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    const dlaM = window.match(/(?:dla|last\s*activity)\s*[:#]?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    const lpM = window.match(/(?:last\s*payment)\s*[:#]?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    const ri = defaultReasonAndInstruction(category, round);

    for (const bureau of bureausFound) {
      const key = `${bureau}:${creditor}:${category}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry: ExtractedNegativeItem = {
        bureau,
        creditorName: creditor.toUpperCase(),
        accountNumber: acctM?.[1],
        category,
        accountType: category.replace(/_/g, " "),
        statusText: category.replace(/_/g, " "),
        balance: balM?.[0],
        dateOpened: openedM?.[1],
        dofd: dofdM?.[1],
        dla: dlaM?.[1],
        lastPaymentDate: lpM?.[1],
        isDisputable: true,
        templateType: pickDefaultTemplate(category, round),
        reason: ri.reason,
        instruction: ri.instruction,
      };
      entry.complianceNotes = buildComplianceNote(entry);
      items.push(entry);
    }
  }

  const inconsistencies = detectCrossBureauInconsistencies(items);
  return {
    engineMode: "DETERMINISTIC",
    scores,
    openAccountCreditors: [],
    inconsistencies,
    items,
    totalDetected: items.length,
    disputableCount: items.filter((i) => i.isDisputable).length,
    excludedCount: items.filter((i) => !i.isDisputable).length,
    summaryNote:
      items.length > 0
        ? `${items.length} partida(s) detectada(s) por motor determinístico.${inconsistencies.length ? ` ${inconsistencies.length} inconsistencia(s) entre burós.` : ""}`
        : "No se detectaron partidas negativas con el motor determinístico; puedes activar supervisión IA opcional o revisar el PDF original.",
  };
}

export async function analyzeCreditReportWithAI(opts: {
  relPath: string;
  mimeType: string;
  round: number;
  openaiApiKey?: string | null;
  openaiModel?: string | null;
  useAI?: boolean;
}): Promise<ReportAnalysisResult> {
  const rawText = await extractReportText(opts.relPath, opts.mimeType);
  if (!rawText || rawText.trim().length < 40) {
    return {
      engineMode: "DETERMINISTIC",
      scores: {},
      openAccountCreditors: [],
      inconsistencies: [],
      items: [],
      totalDetected: 0,
      disputableCount: 0,
      excludedCount: 0,
      summaryNote:
        "El PDF parece ser un escaneo sin texto seleccionable. Sube un PDF descargado directamente de la app de monitoreo.",
    };
  }

  const detResult = deterministicFallbackParse(rawText, opts.round);
  const apiKey = opts.openaiApiKey || process.env.OPENAI_API_KEY;
  const model = opts.openaiModel || "gpt-4o-mini";

  // Principio fundamental: motor determinístico siempre primero; IA es supervisión opcional
  if (opts.useAI === false || !apiKey) {
    return detResult;
  }

  // Redact full 9-digit SSNs before sending to OpenAI
  const safeText = rawText
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "XXX-XX-XXXX")
    .slice(0, 95000);

  const systemPrompt = `You are a strict, accurate credit report analyzer for a credit repair agency (3 bureaus: EQUIFAX, EXPERIAN, TRANSUNION).
Extract ONLY real facts present in the provided credit report text. Never invent accounts or numbers.
Return valid JSON matching this schema:
{
  "scores": { "equifax": number|null, "experian": number|null, "transunion": number|null },
  "openAccountCreditors": string[], // creditor names of OPEN accounts in good standing
  "items": [
    {
      "bureau": "EQUIFAX" | "EXPERIAN" | "TRANSUNION",
      "creditorName": string,
      "creditorAddress": string | null,
      "accountNumber": string | null, // masked as shown in report
      "category": "HARD_INQUIRY" | "LATE_PAYMENT" | "COLLECTION" | "CHARGE_OFF" | "BANKRUPTCY" | "CLOSED_ACCOUNT" | "PUBLIC_RECORD" | "PERSONAL_INFO",
      "accountType": string, // e.g. "Credit Card - Late Payments (Open Account)", "Collection", "Hard Inquiry", "Public Record - Bankruptcy", "Closed Charge Account"
      "statusText": string, // EXACT status + closed date + late counts as reported by THIS bureau, e.g. "Closed (04/24/2024) | Payment Status: Current | Late: 30d:1 60d:0 90d:0"
      "balance": string | null,
      "dateOpened": string | null, // EXACT Date Opened reported by THIS bureau (e.g. "06/24/2019")
      "dofd": string | null, // EXACT Date of First Delinquency if shown
      "dla": string | null, // EXACT Date of Last Activity reported by THIS bureau (e.g. "09/01/2022")
      "lastPaymentDate": string | null, // EXACT Last Payment date reported by THIS bureau
      "specificReason": string | null, // Concrete factual discrepancy for THIS bureau ONLY (citing exact reported dates/status/account# and any cross-bureau difference). NEVER use generic "balance, dates, and status are inaccurate" boilerplate.
      "specificInstruction": string | null, // Concrete requested FCRA §1681i correction naming the exact field(s) to update or delete.
      "isLinkedToOpenAccount": boolean // true ONLY for HARD_INQUIRY if the consumer has an OPEN account with that same creditor
    }
  ]
}
Rules:
1. Create ONE entry per bureau where each negative item appears (so if an account appears on EQ, EX, and TU, emit 3 items with bureau EQUIFAX, EXPERIAN, TRANSUNION — each carrying THAT specific bureau's column values!).
2. Extract exact per-bureau column values from 3-column tables (TransUnion® | Experian® | Equifax®): Account Number, Date Opened, Closed Date, Date of Last Activity (DLA), Last Payment, Balance Owed, Account Status, Payment Status, and 30/60/90 late counts.
3. Include ONLY NEGATIVE / DEROGATORY items: Hard Inquiries, Late Payments, Third-Party Collections, Charge-Offs, Repossessions, Bankruptcies/Public Records, and Closed Derogatory Accounts. NEVER include OPEN accounts in good standing (Payment Status: Current with 30d:0 60d:0 90d:0 late payments) — list those ONLY in openAccountCreditors!
4. Category distinction: use COLLECTION ONLY for third-party debt collection agencies (e.g. Portfolio Recovery, Midland, LVNV, Convergent). Use CHARGE_OFF or CLOSED_ACCOUNT for original creditors/banks (e.g. JPMCB, Chase, Capital One, Wells Fargo, Comenity, Synchrony, Bank of America).
5. For HARD_INQUIRY, set isLinkedToOpenAccount=true if the same creditor is an open account.
6. In specificReason, cite ONLY real facts and real cross-bureau CONTRADICTIONS for the SAME account number (ignore day-01 month normalization like 04/01/2023 vs 04/13/2023). NEVER cite another bureau that AGREES with the negative mark (never write "while Experian indicates a late payment in the same month" or "both bureaus report..."). If bureaus agree on the late payment, cite a DIFFERENT conflicting field (such as DLA, Closed Date, Balance, or a verification point) or state that the specific late notation lacks verifiable payment-record substantiation. Never fabricate facts and never refer to Metro 2 as a federal law.
7. Mandatory legal/factual precision audit rules (NEVER make false contradiction claims):
   - Balance $0 is NOT a contradiction with a charge-off (a paid or settled charge-off lawfully reports a $0 current balance).
   - Status "Paid" or "Closed" is NOT automatically contradictory to a historical charge-off classification.
   - Payment Status "Collection/Chargeoff" is disputable only by verifying whether the classification accurately reflects the account's actual history.
   - A Closed Date requires verification against original creditor records and other verifiable data (never assert it is automatically false without evidence).
   - A Last Payment Date after a Closed Date is NOT automatically incorrect; frame it as an investigation point to verify what that date represents and whether a payment occurred on that date.
   - Late counters of 30d:0 60d:0 90d:0 do NOT by themselves prove no charge-off occurred (late counters and charge-off history are separate fields).
   - A non-visible DOFD on a consumer report view is a point of investigation to verify the DOFD on file, NOT proof by itself that the DOFD is wrong.
   - "U" payment-history codes do NOT prove that late payments did not occur; note only that the displayed history does not allow independent reconciliation of the aggregate counters and must be interpreted under the report legend.
   - Never assume two accounts are identical from a masked account number alone; verify matching creditor name, date opened, and other identifying fields.
- Never attribute settlement remarks or any other remark/comment to another bureau unless that exact bureau's column in the report actually contains that remark.`;

  const modelsToTry = Array.from(new Set([model, "gpt-4o-mini"]));
  let content: string | null = null;
  for (const m of modelsToTry) {
    const isReasoning = /^(gpt-6|gpt-5|o1|o3|o4)/i.test(m);
    const reqBody: Record<string, unknown> = {
      model: m,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Analyze this 3-bureau credit report text (Round ${opts.round}):\n\n${safeText}`,
        },
      ],
    };
    if (!isReasoning) {
      reqBody.temperature = 0.1;
    }
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(reqBody),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error(`OpenAI analyze error (${m}):`, res.status, errText.slice(0, 300));
        continue;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const c = data.choices?.[0]?.message?.content;
      if (c) {
        content = c;
        break;
      }
    } catch (err) {
      console.error(`OpenAI analyze fetch exception (${m}):`, err);
    }
  }

  if (!content) {
    return deterministicFallbackParse(rawText, opts.round);
  }

  const parsed = JSON.parse(content) as {
    scores?: { equifax?: number | null; experian?: number | null; transunion?: number | null };
    openAccountCreditors?: string[];
    items?: Array<{
      bureau?: string;
      creditorName?: string;
      creditorAddress?: string | null;
      accountNumber?: string | null;
      category?: string;
      accountType?: string;
      statusText?: string;
      balance?: string | null;
      dateOpened?: string | null;
      dofd?: string | null;
      dla?: string | null;
      lastPaymentDate?: string | null;
      specificReason?: string | null;
      specificInstruction?: string | null;
      isLinkedToOpenAccount?: boolean;
    }>;
  };

  const openSet = new Set(
    (parsed.openAccountCreditors || []).map((c) => normalizeCreditor(c))
  );

  const validBureaus = new Set(["EQUIFAX", "EXPERIAN", "TRANSUNION"]);
  const validCategories = new Set([
    "HARD_INQUIRY",
    "LATE_PAYMENT",
    "COLLECTION",
    "CHARGE_OFF",
    "BANKRUPTCY",
    "CLOSED_ACCOUNT",
    "PUBLIC_RECORD",
    "PERSONAL_INFO",
  ]);

  const items: ExtractedNegativeItem[] = [];
  for (const raw of parsed.items || []) {
    const bureau = (raw.bureau || "").toUpperCase();
    if (!validBureaus.has(bureau)) continue;
    const creditorName = (raw.creditorName || "").trim();
    if (!creditorName) continue;
    const category = validCategories.has((raw.category || "").toUpperCase())
      ? ((raw.category || "").toUpperCase() as ExtractedNegativeItem["category"])
      : "COLLECTION";

    const normCred = normalizeCreditor(creditorName);
    const statusLow = (raw.statusText || "").toLowerCase();

    // Deterministic guard #1: NEVER include ANY positive account (Open OR Paid/Closed in good standing with 0 lates and no derogatory status)!
    const hasAnyLate =
      /30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]|120d\s*:\s*[1-9]/.test(statusLow) ||
      (/\blate\b/.test(statusLow) &&
        !/\bnever late\b/.test(statusLow) &&
        !/late\s*:\s*30d\s*:\s*0\s+60d\s*:\s*0\s+90d\s*:\s*0/.test(statusLow));
    const hasDerog =
      /charge[\s-]?off|collection|delinquent|past due|derogatory|repossession|bankruptcy|foreclosure|settled for less|profit and loss|written off/.test(
        statusLow
      );
    const hasCurrentOrPaid =
      /\bcurrent\b|\bpays as agreed\b|\bpaid as agreed\b|\bnever late\b|\bgood standing\b|\bpaid in full\b/.test(
        statusLow
      ) || (/\bpaid\b/.test(statusLow) && !/\bpaid\s+collection\b|\bpaid\s+charge[\s-]?off\b/.test(statusLow));
    const isPositiveGoodStanding =
      category !== "HARD_INQUIRY" &&
      category !== "PERSONAL_INFO" &&
      hasCurrentOrPaid &&
      !hasAnyLate &&
      !hasDerog;
    if (isPositiveGoodStanding) {
      if (/\bopen\b/.test(statusLow)) openSet.add(normCred);
      continue;
    }

    // Deterministic guard #2: Original creditor banks are CHARGE_OFF/CLOSED_ACCOUNT, never third-party COLLECTION
    let finalCategory = category;
    if (
      finalCategory === "COLLECTION" &&
      /\b(jpmcb|chase|wfbna|wells fargo|capital one|comenity|synchrony|citibank|discover|amex|bank of america|mohela|navient|nelnet|dept of ed|dofed)\b/i.test(
        creditorName
      )
    ) {
      finalCategory = /charge[\s-]?off/i.test(statusLow) ? "CHARGE_OFF" : "CLOSED_ACCOUNT";
    }

    const linkedOpen =
      finalCategory === "HARD_INQUIRY" &&
      (Boolean(raw.isLinkedToOpenAccount) ||
        (normCred.length >= 4 &&
          Array.from(openSet).some(
            (o) => o.includes(normCred) || normCred.includes(o)
          )));

    const ri = defaultReasonAndInstruction(finalCategory, opts.round);
    const entry: ExtractedNegativeItem = {
      bureau: bureau as ExtractedNegativeItem["bureau"],
      creditorName,
      creditorAddress: raw.creditorAddress || undefined,
      accountNumber: raw.accountNumber || undefined,
      category: finalCategory,
      accountType: raw.accountType || finalCategory.replace(/_/g, " "),
      statusText: raw.statusText || undefined,
      balance: raw.balance || undefined,
      dateOpened: raw.dateOpened || undefined,
      dofd: raw.dofd || undefined,
      dla: raw.dla || undefined,
      lastPaymentDate: raw.lastPaymentDate || undefined,
      isDisputable: !linkedOpen,
      nonDisputableReason: linkedOpen
        ? "Indagación vinculada a cuenta abierta (excluida automáticamente; auditable por separado)"
        : undefined,
      templateType: pickDefaultTemplate(finalCategory, opts.round),
      reason:
        typeof raw.specificReason === "string" && raw.specificReason.trim()
          ? raw.specificReason.trim()
          : ri.reason,
      instruction:
        typeof raw.specificInstruction === "string" && raw.specificInstruction.trim()
          ? raw.specificInstruction.trim()
          : ri.instruction,
    };
    entry.complianceNotes = buildComplianceNote(entry);
    items.push(entry);
  }

  const finalItems = items;
  const inconsistencies = detectCrossBureauInconsistencies(finalItems);
  const disputableCount = finalItems.filter((i) => i.isDisputable).length;
  const excludedCount = finalItems.length - disputableCount;

  return {
    engineMode: "DETERMINISTIC+AI_SUPERVISION",
    scores: parsed.scores || detResult.scores || {},
    openAccountCreditors: parsed.openAccountCreditors || [],
    inconsistencies,
    items: finalItems,
    totalDetected: finalItems.length,
    disputableCount,
    excludedCount,
    summaryNote: `${finalItems.length} partida(s) detectada(s) (motor determinístico + supervisión IA); ${disputableCount} disputable(s), ${excludedCount} excluida(s) automáticamente${inconsistencies.length ? `, ${inconsistencies.length} inconsistencia(s) entre burós.` : "."}`,
  };
}
