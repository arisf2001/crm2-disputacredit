import { PRO_DISPUTE_LIBRARY, LEGAL_PROVISIONS, type TargetEntity } from "./pro-dispute-library";
import { buildPrecisionLetterFields, type LetterItemFact, type LetterDocInfo } from "./letter-facts";

export interface ExtendedLetterItemFact extends LetterItemFact {
  creditorAddress?: string | null;
  pastDue?: string | null;
  dateClosed?: string | null;
  lastReported?: string | null;
  lastVerified?: string | null;
  targetEntity?: string | null;
}

export interface PriorResponseSummary {
  round: number;
  bureau: string;
  outcome: string;
  notes?: string | null;
  receivedAt: string;
}

export interface QualityViolation {
  rule: string;
  severity: "BLOCKER" | "WARNING";
  message: string;
}

export interface DisputeQualityReport {
  modelUsed: string;
  shouldDispute: boolean;
  skipReason?: string;
  selectedTemplateCode: string;
  targetEntity: TargetEntity;
  round: number;
  detectedIssues: string[];
  applicableLaws: string[];
  supportingFacts: string[];
  supportingDocuments: string[];
  missingInfo: string[];
  violations: QualityViolation[];
  passed: boolean;
}

export function isOriginalCreditorBank(creditorName: string): boolean {
  return /\b(jpmcb|chase|wfbna|wells fargo|capital one|comenity|synchrony|citibank|discover|amex|american express|bank of america|barclays|us bank|pnc|td bank|mohela|navient|nelnet|dept of ed|dofed|ally|toyota|honda|ford credit|sofi)\b/i.test(
    creditorName
  );
}

export function isPositiveGoodStandingAccount(item: ExtendedLetterItemFact): boolean {
  if (item.category === "HARD_INQUIRY" || item.category === "PERSONAL_INFO") return false;
  const st = (item.statusText || "").toLowerCase();
  const hasGoodStatus =
    /\bopen\b/.test(st) ||
    /\bpaid\b/.test(st) ||
    /\bclosed\b/.test(st) ||
    /\bcurrent\b/.test(st) ||
    /\bpays as agreed\b|\bpaid as agreed\b|\bnever late\b|\bgood standing\b/.test(st);
  const hasCurrentOrPaid =
    /\bcurrent\b|\bpays as agreed\b|\bpaid as agreed\b|\bnever late\b|\bgood standing\b|\bpaid in full\b/.test(st) ||
    (/\bpaid\b/.test(st) && !/\bpaid\s+collection\b|\bpaid\s+charge[\s-]?off\b/.test(st));
  const hasAnyLate =
    /30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]|120d\s*:\s*[1-9]/.test(st) ||
    (/\blate\b/.test(st) && !/\bnever late\b/.test(st) && !/late\s*:\s*30d\s*:\s*0\s+60d\s*:\s*0\s+90d\s*:\s*0/.test(st));
  const noDerog =
    !/charge[\s-]?off|collection|delinquent|past due|derogatory|repossession|bankruptcy|foreclosure|settled for less|profit and loss|written off/.test(
      st
    );
  const zeroPastDue = !item.pastDue || /^\$?0(\.00)?$/.test(item.pastDue.trim());
  return hasGoodStatus && hasCurrentOrPaid && !hasAnyLate && noDerog && zeroPastDue;
}

/**
 * Deterministic Section-9 Quality Control Validator.
 * Enforces all 11 mandatory error controls before any letter is finalized.
 */
export function validateDisputeQuality(opts: {
  letterText: string;
  templateCode: string;
  targetEntity: TargetEntity;
  round: number;
  items: ExtendedLetterItemFact[];
  docs: LetterDocInfo[];
  priorResponses?: PriorResponseSummary[];
  consumerConfirmedPayment?: boolean;
  hasIdentityTheftReport?: boolean;
}): { violations: QualityViolation[]; missingInfo: string[]; passed: boolean } {
  const violations: QualityViolation[] = [];
  const missingInfo: string[] = [];
  const low = opts.letterText.toLowerCase();
  const docTypes = new Set(opts.docs.map((d) => d.type));

  // Control 1: Never confuse DLA with Last Reported
  if (/date of last activity.{0,40}(same as|equals|is the)\s+last reported/i.test(opts.letterText)) {
    violations.push({
      rule: "NO_CONFUSE_DLA_LAST_REPORTED",
      severity: "BLOCKER",
      message: "La carta confunde Date of Last Activity (DLA) con Last Reported.",
    });
  }

  // Control 2: Never confuse Last Verified with consumer account activity
  if (/last verified.{0,40}(means|equals|shows)\s+(payment|consumer|account)\s+activity/i.test(opts.letterText)) {
    violations.push({
      rule: "NO_CONFUSE_LAST_VERIFIED",
      severity: "BLOCKER",
      message: "La carta confunde Last Verified con actividad del consumidor.",
    });
  }

  // Control 3: Never declare identity theft / §605B without supporting report/facts
  if (
    (opts.templateCode === "PRO_A02_R1" || /1681c-2|§\s*605b|victim of identity theft/i.test(opts.letterText)) &&
    !opts.hasIdentityTheftReport &&
    !opts.docs.some((d) => /police|ftc|theft|affidavit/i.test(d.fileName))
  ) {
    violations.push({
      rule: "NO_FRAUD_WITHOUT_EVIDENCE",
      severity: "BLOCKER",
      message: "Se invoca robo de identidad / FCRA §605B sin reporte policial o FTC Identity Theft Report adjunto.",
    });
    missingInfo.push("FTC Identity Theft Report o reporte policial requerido para invocar FCRA §605B.");
  }

  // Control 4: Never claim payment was made without proof or consumer confirmation
  if (
    (opts.templateCode === "PRO_B02_R1" || /\bpayment was (made|sent|tendered)\b/i.test(opts.letterText)) &&
    !opts.consumerConfirmedPayment &&
    !opts.docs.some((d) => /receipt|statement|payment|bank|check|paid|settlement/i.test(d.fileName))
  ) {
    violations.push({
      rule: "NO_PAYMENT_CLAIM_WITHOUT_PROOF",
      severity: "BLOCKER",
      message: "Afirma pago realizado sin comprobante bancario/recibo ni confirmación expresa del consumidor.",
    });
    missingInfo.push("Comprobante de pago, estado bancario o declaración expresa del consumidor.");
  }

  // Control 5: Never claim attached documents that do not exist
  if (opts.docs.filter((d) => d.type !== "SIGNATURE").length === 0) {
    if (/enclosed.{0,40}(photo identification|government id|utility bill|ssn)/i.test(opts.letterText)) {
      violations.push({
        rule: "NO_PHANTOM_ATTACHMENTS",
        severity: "BLOCKER",
        message: "La carta afirma incluir documentos adjuntos que no existen en el expediente del cliente.",
      });
    }
    missingInfo.push("Faltan documentos de identificación/dirección del cliente en el expediente.");
  } else {
    if (!docTypes.has("ID_FRONT")) missingInfo.push("Falta identificación oficial (ID_FRONT) en el expediente.");
    if (!docTypes.has("PROOF_OF_ADDRESS")) missingInfo.push("Falta comprobante de dirección (PROOF_OF_ADDRESS).");
  }

  // Control 6: Never request deletion of positive open accounts in good standing
  const positiveItems = opts.items.filter(isPositiveGoodStandingAccount);
  if (positiveItems.length > 0) {
    violations.push({
      rule: "NO_DISPUTE_POSITIVE_ACCOUNTS",
      severity: "BLOCKER",
      message: `Cuenta(s) positiva(s) abierta(s) al día sin atrasos incluida(s): ${positiveItems
        .map((i) => i.creditorName)
        .join(", ")}.`,
    });
  }

  // Control 7: Never demand original wet-ink signed contract as universal statutory requirement
  if (/original signed contract is required by (federal )?law|wet[- ]ink signature.{0,40}required/i.test(opts.letterText)) {
    violations.push({
      rule: "NO_FALSE_CONTRACT_REQUIREMENT",
      severity: "BLOCKER",
      message: "Exige contrato original firmado como requisito legal universal inexistente.",
    });
  }

  // Control 8: Recipient vs Law validation (Section 5 & Section 9)
  if (opts.targetEntity === "CRA" && /1692g|fdcpa\s*§?\s*809/i.test(opts.letterText)) {
    violations.push({
      rule: "WRONG_LAW_FOR_RECIPIENT",
      severity: "BLOCKER",
      message: "FDCPA §809 (15 U.S.C. §1692g) no aplica a burós de crédito (CRA), solo a debt collectors.",
    });
  }
  if (
    opts.targetEntity === "FURNISHER" &&
    /1692g|fdcpa\s*§?\s*809/i.test(opts.letterText) &&
    opts.items.some((i) => isOriginalCreditorBank(i.creditorName))
  ) {
    violations.push({
      rule: "WRONG_LAW_FOR_ORIGINAL_CREDITOR",
      severity: "BLOCKER",
      message: "FDCPA §809 no aplica a bancos/acreedores originales cobrando su propia deuda.",
    });
  }
  if (opts.targetEntity === "CRA" && /15 u\.s\.c\.\s*§?\s*1666\b|fair credit billing act/i.test(opts.letterText)) {
    violations.push({
      rule: "WRONG_LAW_FCBA_TO_CRA",
      severity: "BLOCKER",
      message: "FCBA (15 U.S.C. §1666) aplica a emisores de tarjetas (Furnishers), no a burós (CRA).",
    });
  }
  if (/metro\s*2.{0,30}(federal law|statute|required by law)/i.test(opts.letterText)) {
    violations.push({
      rule: "METRO2_NOT_FEDERAL_LAW",
      severity: "BLOCKER",
      message: "Metro 2 es un estándar técnico de industria, nunca una ley federal.",
    });
  }

  // Control 9: Self-defeating cross-bureau agreement check
  if (/\bin the same month\b|\balso (shows|reports|indicates)\b|\bboth (show|report|indicate)\b/i.test(low)) {
    violations.push({
      rule: "NO_SELF_DEFEATING_AGREEMENT",
      severity: "WARNING",
      message: "Se citó otro buró que coincide con el dato negativo en lugar de contradecirlo.",
    });
  }

  // Control 10: direct recipients need a real mailing address, not the fallback.
  if (opts.targetEntity === "FURNISHER" || opts.targetEntity === "DEBT_COLLECTOR") {
    const withoutAddress = opts.items.filter(
      (i) => !i.creditorAddress || !i.creditorAddress.trim()
    );
    if (withoutAddress.length > 0) {
      violations.push({
        rule: "MISSING_RECIPIENT_ADDRESS",
        severity: "BLOCKER",
        message:
          "Falta la dirección postal del acreedor/cobrador; la carta directa no puede enviarse sin destinatario verificable.",
      });
      missingInfo.push("Dirección postal de disputas del acreedor/cobrador requerida para la carta directa.");
    }
    if (opts.items.every((i) => !i.accountNumber)) {
      missingInfo.push("Falta número de cuenta del acreedor/cobrador para identificar la partida.");
    }
  }

  // Control 11: Do not repeat arguments for already resolved/deleted items
  if (opts.priorResponses && opts.priorResponses.some((r) => r.outcome === "DELETED")) {
    violations.push({
      rule: "NO_REPEAT_RESOLVED_ITEMS",
      severity: "WARNING",
      message: "Existen respuestas previas marcadas como DELETED; verificar que no se re-dispute una cuenta ya eliminada.",
    });
  }

  const hasBlocker = violations.some((v) => v.severity === "BLOCKER");
  return { violations, missingInfo, passed: !hasBlocker };
}

/**
 * Deterministic multi-factor template selector (used both standalone and as guardrail for OpenAI).
 */
export function selectBestProTemplate(opts: {
  item: ExtendedLetterItemFact;
  allClientItems: ExtendedLetterItemFact[];
  round: number;
  targetEntity?: TargetEntity;
  priorResponses?: PriorResponseSummary[];
  availableCodes: Set<string>;
  hasIdentityTheftReport?: boolean;
}): { code: string; targetEntity: TargetEntity; detectedIssues: string[]; shouldDispute: boolean; skipReason?: string } {
  const { item, round, priorResponses = [], availableCodes } = opts;
  const detectedIssues: string[] = [];

  if (isPositiveGoodStandingAccount(item)) {
    return {
      code: "",
      targetEntity: "CRA",
      detectedIssues: ["Positive open account in good standing (0 lates, Current)"],
      shouldDispute: false,
      skipReason: "Cuenta positiva abierta al día sin atrasos ni errores verificables; no debe disputarse.",
    };
  }

  const target: TargetEntity =
    opts.targetEntity ||
    (item.targetEntity as TargetEntity) ||
    "CRA";

  const st = (item.statusText || "").toLowerCase();
  const cat = (item.category || "").toUpperCase();
  const isBank = isOriginalCreditorBank(item.creditorName);

  const pick = (candidates: string[]): string => {
    for (const c of candidates) {
      if (availableCodes.has(c)) return c;
    }
    const fallback = Array.from(availableCodes)
      .filter((c) => c !== "UPDATE_LETTER")
      .sort(
        (a, b) =>
          Number(!a.startsWith("PRO_")) - Number(!b.startsWith("PRO_")) ||
          a.localeCompare(b)
      );
    return fallback[0] || "PRO_C07_R1";
  };

  // Direct Debt Collector routing
  if (target === "DEBT_COLLECTOR" && !isBank) {
    detectedIssues.push("Third-party debt collector direct communication");
    return {
      code: pick(["PRO_E07_DC", "PRO_DC_DISPUTE"]),
      targetEntity: "DEBT_COLLECTOR",
      detectedIssues,
      shouldDispute: true,
    };
  }

  // Direct Furnisher routing
  if (target === "FURNISHER") {
    detectedIssues.push("Direct furnisher dispute under FCRA §623(a)(8) & Reg V 12 CFR §1022.43");
    if (/authorized user/i.test(st)) {
      return { code: pick(["PRO_FURN_ECOA", "PRO_FURN_DIRECT"]), targetEntity: "FURNISHER", detectedIssues, shouldDispute: true };
    }
    return { code: pick(["PRO_FURN_DIRECT"]), targetEntity: "FURNISHER", detectedIssues, shouldDispute: true };
  }

  // Regulatory Escalation
  if (target === "REGULATOR") {
    detectedIssues.push("Formal CFPB / State AG escalation after unresolved prior rounds");
    return { code: pick(["PRO_ESCALATION_CFPB", "PRO_R3_UNRESOLVED"]), targetEntity: "REGULATOR", detectedIssues, shouldDispute: true };
  }

  // Round 3 CRA
  if (round >= 3) {
    detectedIssues.push("Persistent unresolved inaccuracy after Rounds 1 & 2");
    return { code: pick(["PRO_R3_UNRESOLVED", "PRO_R2_MOV", "MASTER_S03"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }

  // Round 2 CRA — inspect prior BureauResponse outcome!
  if (round === 2) {
    const lastResp = priorResponses.find((r) => r.bureau === item.bureau) || priorResponses[0];
    if (lastResp?.outcome === "VERIFIED" || lastResp?.outcome === "NO_CHANGE") {
      detectedIssues.push("Prior R1 marked Verified without resolving factual discrepancy");
      return { code: pick(["PRO_R2_VERIFIED", "PRO_R2_MOV", "MASTER_S01"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
    }
    if (lastResp?.outcome === "MODIFIED" || lastResp?.outcome === "INCOMPLETE") {
      detectedIssues.push("Partial correction in R1; remaining fields unresolved");
      return { code: pick(["PRO_R2_PARTIAL", "MASTER_S02"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
    }
    if (lastResp?.outcome === "INSUFFICIENT_INFO") {
      detectedIssues.push("Improper frivolous / insufficient-info determination");
      return { code: pick(["PRO_R2_FRIVOLOUS", "MASTER_S05"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
    }
    detectedIssues.push("Round 2 follow-up / Method of Verification");
    return { code: pick(["PRO_R2_MOV", "PRO_R2_VERIFIED", "MASTER_S03"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }

  // Round 1 CRA — multi-factor classification
  if (cat === "HARD_INQUIRY") {
    detectedIssues.push("Unauthorized hard inquiry lacking permissible purpose (§604)");
    return { code: pick(["PRO_A06_R1", "MASTER_P09", "INQUIRIES_R1"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "PERSONAL_INFO") {
    detectedIssues.push("Inaccurate personal identifying information");
    return { code: pick(["PRO_A07_R1", "MASTER_P01", "UPDATE_LETTER"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "BANKRUPTCY" || /bankruptcy|chapter 7|chapter 13/i.test(st)) {
    detectedIssues.push("Bankruptcy / discharged account reporting error");
    return { code: pick(["PRO_F03_R1", "MASTER_P10"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "REPOSSESSION" || /repossession|repo\b/i.test(st)) {
    detectedIssues.push("Repossession reporting error");
    return { code: pick(["PRO_C08_R1", "PRO_C07_R1", "MASTER_P07"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (/medical|hospital|clinic|radiology|ambulance/i.test(item.creditorName)) {
    detectedIssues.push("Medical debt collection reporting inaccuracy");
    return { code: pick(["PRO_F01_R1", "PRO_E01_R1", "MASTER_P08"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (/mohela|navient|nelnet|dept of ed|dofed|student loan/i.test(item.creditorName)) {
    detectedIssues.push("Student loan reporting inaccuracy");
    return { code: pick(["PRO_F02_R1", "PRO_B01_R1", "MASTER_P05"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "COLLECTION" && !isBank) {
    if (/paid|settled/i.test(st) && item.balance && !/^\$?0(\.00)?$/.test(item.balance.trim())) {
      detectedIssues.push("Paid collection still reporting balance");
      return { code: pick(["PRO_E02_R1", "MASTER_P08"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
    }
    if (!item.dofd) detectedIssues.push("Missing verified DOFD on collection tradeline");
    detectedIssues.push("Third-party collection account discrepancy");
    return { code: pick(["PRO_E01_R1", "PRO_E04_R1", "MASTER_P08"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "CHARGE_OFF" || /charge[\s-]?off/i.test(st)) {
    if (!item.dofd) detectedIssues.push("Omitted DOFD on charge-off (§605(c))");
    detectedIssues.push("Charge-off status/balance/dates discrepancy");
    return { code: pick(["PRO_C07_R1", "MASTER_P07"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "LATE_PAYMENT" || /30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]/i.test(st)) {
    detectedIssues.push("Late-payment history discrepancy");
    return { code: pick(["PRO_B01_R1", "PRO_B04_R1", "MASTER_P05"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }
  if (cat === "CLOSED_ACCOUNT" || /\bclosed\b/i.test(st)) {
    detectedIssues.push("Closed account status / closure-date discrepancy");
    return { code: pick(["PRO_D06_R1", "PRO_C05_R1", "MASTER_P10"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
  }

  detectedIssues.push("Cross-bureau / tradeline accuracy discrepancy");
  return { code: pick(["PRO_F07_R1", "PRO_C01_R1", "MASTER_P13"]), targetEntity: "CRA", detectedIssues, shouldDispute: true };
}

/**
 * OpenAI gpt-6.3-astra Intelligent Selection, Personalization & Quality Audit Engine.
 * Falls back cleanly to the deterministic engine if API key is absent or request fails.
 */
export async function evaluateAndBuildDisputeWithAI(opts: {
  apiKey?: string | null;
  model?: string | null;
  bureau: string;
  targetEntity: TargetEntity;
  round: number;
  groupItems: ExtendedLetterItemFact[];
  allClientItems: ExtendedLetterItemFact[];
  clientName: string;
  clientAddress: string;
  clientSsn4: string;
  clientDob: string;
  todayStr: string;
  docs: LetterDocInfo[];
  priorResponses?: PriorResponseSummary[];
  previousDisputeDate?: string | null;
  availableTemplates: Array<{ code: string; name: string; category: string; subcategory?: string | null; targetEntity?: string | null; round: number; bodyText: string }>;
  useOpenAI?: boolean;
}): Promise<{
  templateCode: string;
  bodyText: string;
  qualityReport: DisputeQualityReport;
}> {
  const availableCodes = new Set(opts.availableTemplates.map((t) => t.code));
  const tplMap = new Map(opts.availableTemplates.map((t) => [t.code, t]));

  // Step 1: Deterministic pre-evaluation & positive-account guard
  const primary = opts.groupItems[0];
  const det = selectBestProTemplate({
    item: primary,
    allClientItems: opts.allClientItems,
    round: opts.round,
    targetEntity: opts.targetEntity,
    priorResponses: opts.priorResponses,
    availableCodes,
  });

  if (!det.shouldDispute) {
    return {
      templateCode: "",
      bodyText: "",
      qualityReport: {
        modelUsed: "DETERMINISTIC_GUARD",
        shouldDispute: false,
        skipReason: det.skipReason,
        selectedTemplateCode: "",
        targetEntity: opts.targetEntity,
        round: opts.round,
        detectedIssues: det.detectedIssues,
        applicableLaws: [],
        supportingFacts: [],
        supportingDocuments: [],
        missingInfo: [],
        violations: [
          {
            rule: "NO_DISPUTE_POSITIVE_ACCOUNTS",
            severity: "BLOCKER",
            message: det.skipReason || "Sin fundamento válido para disputar.",
          },
        ],
        passed: false,
      },
    };
  }

  let selectedCode = det.code;
  let modelUsed = "DETERMINISTIC_PRO_ENGINE";
  let aiDetectedIssues = det.detectedIssues;
  let aiSupportingFacts: string[] = [];
  let aiMissingInfo: string[] = [];
  let aiCustomDisputeReason: string | null = null;
  let aiCustomRequestedAction: string | null = null;

  // Step 2: OpenAI gpt-6.3-astra high-reasoning structured evaluation
  if (opts.useOpenAI !== false && opts.apiKey) {
    const preferredModel = opts.model || "gpt-6.3-astra";
    const catalog = opts.availableTemplates
      .filter((t) => t.code !== "UPDATE_LETTER")
      .map((t) => `${t.code} | ${t.name} | target=${t.targetEntity || "CRA"} | R${t.round}`)
      .join("\n");

    const systemPrompt = `You are a senior U.S. FCRA / FDCPA / Regulation V credit-dispute compliance specialist.
Analyze the consumer account(s) below and return STRICT JSON ONLY matching this schema:
{
  "shouldDispute": true,
  "skipReason": null,
  "selectedTemplateCode": "exact code from the active catalog",
  "detectedIssues": ["concise factual issue 1"],
  "supportingFacts": ["exact fact from the report backing the dispute"],
  "missingInfo": ["any essential missing info or document, or empty array"],
  "structuredDisputeBlock": "Professional U.S. English 6-stage factual block strictly in order: 1. Report Source -> 2. Disputed Field Identified -> 3. Comparison / Factual Discrepancy -> 4. Documentary Verification -> 5. Legal Basis -> 6. Specific Request",
  "specificRequestedCorrection": "Concrete field-level correction or deletion request under applicable federal law"
}
MANDATORY COMPLIANCE RULES (NEVER VIOLATE):
1. NEVER dispute an open positive account in good standing (Open + Current + 0 lates). Set shouldDispute=false if no valid discrepancy exists.
2. NEVER confuse Date of Last Activity (DLA) with Last Reported, or Last Verified with consumer account activity.
3. NEVER assume a cross-bureau difference alone proves which bureau is correct — demand furnisher-level verification of the accurate record.
4. NEVER cite another bureau that AGREES with the negative mark. Ignore day-01 month normalization (e.g. 04/01/2023 vs 04/13/2023).
5. NEVER claim identity theft (§605B) without an Identity Theft Report, or claim payment was made without proof.
6. NEVER cite FDCPA §809 (15 U.S.C. §1692g) to a CRA or original bank; NEVER cite FCBA (§1666) to a CRA; NEVER call Metro 2 a federal law.
7. NEVER reference documents that are not in the client's enclosed document list.
8. NEVER demand an original signed wet-ink contract as a statutory mandate.
9. selectedTemplateCode MUST be an exact code from the Active Template Catalog provided.`;

    const userPayload = JSON.stringify({
      bureau: opts.bureau,
      targetEntity: opts.targetEntity,
      round: opts.round,
      todayStr: opts.todayStr,
      previousDisputeDate: opts.previousDisputeDate || null,
      enclosedDocuments: opts.docs.filter((d) => d.type !== "SIGNATURE"),
      priorResponses: opts.priorResponses || [],
      disputedItems: opts.groupItems.map((i) => ({
        creditorName: i.creditorName,
        accountNumber: i.accountNumber,
        category: i.category,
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
        reason: i.reason,
      })),
      sameReportOtherBureauItems: opts.allClientItems
        .filter(
          (o) =>
            o.bureau !== opts.bureau &&
            o.category !== "HARD_INQUIRY" &&
            opts.groupItems.some(
              (g) =>
                (!g.reportId || !o.reportId || g.reportId === o.reportId) &&
                g.creditorName.toUpperCase() === o.creditorName.toUpperCase()
            )
        )
        .map((o) => ({
          bureau: o.bureau,
          creditorName: o.creditorName,
          accountNumber: o.accountNumber,
          statusText: o.statusText,
          balance: o.balance,
          dateOpened: o.dateOpened,
          dateClosed: o.dateClosed,
          dofd: o.dofd,
          dla: o.dla,
          lastPaymentDate: o.lastPaymentDate,
        })),
      activeTemplateCatalog: catalog,
    });

    const modelsToTry = preferredModel === "gpt-6.3-astra" ? ["gpt-6.3-astra", "gpt-5.4", "gpt-4o-mini"] : [preferredModel, "gpt-6.3-astra", "gpt-4o-mini"];
    for (const mdl of modelsToTry) {
      try {
        const body: Record<string, unknown> = {
          model: mdl,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPayload },
          ],
        };
        if (/^(gpt-6|gpt-5|o3|o4)/.test(mdl)) {
          body.reasoning_effort = "high";
        } else {
          body.temperature = 0.1;
        }

        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${opts.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) continue;
        const json = await res.json();
        const content = json.choices?.[0]?.message?.content;
        if (!content) continue;
        const parsed = JSON.parse(content);
        modelUsed = mdl;
        if (parsed.selectedTemplateCode && availableCodes.has(parsed.selectedTemplateCode)) {
          selectedCode = parsed.selectedTemplateCode;
        }
        if (Array.isArray(parsed.detectedIssues) && parsed.detectedIssues.length > 0) {
          aiDetectedIssues = parsed.detectedIssues.map(String);
        }
        if (Array.isArray(parsed.supportingFacts)) {
          aiSupportingFacts = parsed.supportingFacts.map(String);
        }
        if (Array.isArray(parsed.missingInfo)) {
          aiMissingInfo = parsed.missingInfo.map(String);
        }
        if (typeof parsed.structuredDisputeBlock === "string" && parsed.structuredDisputeBlock.trim().length > 40) {
          aiCustomDisputeReason = parsed.structuredDisputeBlock.trim();
        }
        if (typeof parsed.specificRequestedCorrection === "string" && parsed.specificRequestedCorrection.trim().length > 15) {
          aiCustomRequestedAction = parsed.specificRequestedCorrection.trim();
        }
        break;
      } catch {
        continue;
      }
    }
  }

  // Step 3: Build final fields & render chosen active template
  const tpl = tplMap.get(selectedCode) || opts.availableTemplates[0];
  const fields = buildPrecisionLetterFields({
    templateCode: selectedCode,
    bureau: opts.bureau,
    groupItems: opts.groupItems,
    allClientItems: opts.allClientItems,
    clientName: opts.clientName,
    clientAddress: opts.clientAddress,
    clientSsn4: opts.clientSsn4,
    clientDob: opts.clientDob,
    todayStr: opts.todayStr,
    docs: opts.docs,
    previousDisputeDate: opts.previousDisputeDate,
  });

  if (aiCustomDisputeReason) {
    fields.DISPUTE_REASON = aiCustomDisputeReason;
    fields.REASON = aiCustomDisputeReason;
  }
  if (aiCustomRequestedAction) {
    fields.REQUESTED_CORRECTION = aiCustomRequestedAction;
    fields.CORRECT_INFORMATION = aiCustomRequestedAction;
    fields.INSTRUCTION = aiCustomRequestedAction;
  }

  let bodyText = tpl?.bodyText || "";
  for (const [k, v] of Object.entries(fields)) {
    bodyText = bodyText.replaceAll(`{{${k}}}`, v ?? "");
  }

  // Step 4: Run mandatory Section-9 Quality Control Audit
  const qc = validateDisputeQuality({
    letterText: bodyText,
    templateCode: selectedCode,
    targetEntity: opts.targetEntity,
    round: opts.round,
    items: opts.groupItems,
    docs: opts.docs,
    priorResponses: opts.priorResponses,
  });

  // If AI output triggered a BLOCKER violation, safely fall back to deterministic precision block!
  if (!qc.passed && aiCustomDisputeReason) {
    const safeFields = buildPrecisionLetterFields({
      templateCode: det.code,
      bureau: opts.bureau,
      groupItems: opts.groupItems,
      allClientItems: opts.allClientItems,
      clientName: opts.clientName,
      clientAddress: opts.clientAddress,
      clientSsn4: opts.clientSsn4,
      clientDob: opts.clientDob,
      todayStr: opts.todayStr,
      docs: opts.docs,
      previousDisputeDate: opts.previousDisputeDate,
    });
    selectedCode = det.code;
    const safeTpl = tplMap.get(selectedCode) || tpl;
    bodyText = safeTpl?.bodyText || "";
    for (const [k, v] of Object.entries(safeFields)) {
      bodyText = bodyText.replaceAll(`{{${k}}}`, v ?? "");
    }
    modelUsed = `${modelUsed}+DETERMINISTIC_SAFEGUARD`;
  }

  const finalQc = validateDisputeQuality({
    letterText: bodyText,
    templateCode: selectedCode,
    targetEntity: opts.targetEntity,
    round: opts.round,
    items: opts.groupItems,
    docs: opts.docs,
    priorResponses: opts.priorResponses,
  });

  const proMeta = PRO_DISPUTE_LIBRARY.find((p) => p.template_id === selectedCode);
  const laws = proMeta?.applicable_laws || [LEGAL_PROVISIONS.FCRA_611.citation];

  return {
    templateCode: selectedCode,
    bodyText,
    qualityReport: {
      modelUsed,
      shouldDispute: true,
      selectedTemplateCode: selectedCode,
      targetEntity: opts.targetEntity,
      round: opts.round,
      detectedIssues: aiDetectedIssues,
      applicableLaws: laws,
      supportingFacts:
        aiSupportingFacts.length > 0
          ? aiSupportingFacts
          : opts.groupItems.map(
              (i) =>
                `${i.creditorName} (${i.accountNumber || "N/A"}) on ${i.bureau}: Status=${i.statusText || "N/A"}, Balance=${i.balance || "N/A"}, DLA=${i.dla || "N/A"}, DOFD=${i.dofd || "Omitted"}`
            ),
      supportingDocuments: opts.docs
        .filter((d) => d.type !== "SIGNATURE")
        .map((d) => `${d.type}: ${d.fileName}`),
      missingInfo: Array.from(new Set([...aiMissingInfo, ...finalQc.missingInfo])),
      violations: finalQc.violations,
      passed: finalQc.passed,
    },
  };
}
