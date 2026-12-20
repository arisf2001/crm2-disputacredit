import { BUREAU_INFO } from "./format";

export interface LetterItemFact {
  id: string;
  reportId?: string | null;
  bureau: string;
  creditorName: string;
  accountNumber: string | null;
  category: string;
  accountType?: string | null;
  statusText: string | null;
  balance: string | null;
  dateOpened: string | null;
  dofd: string | null;
  dla: string | null;
  lastPaymentDate: string | null;
  complianceNotes?: string | null;
  reason: string | null;
  instruction: string | null;
}

export interface LetterDocInfo {
  type: string;
  fileName: string;
}

function bureauDisplayName(bureau: string): string {
  if (bureau === "EQUIFAX") return "Equifax";
  if (bureau === "EXPERIAN") return "Experian";
  if (bureau === "TRANSUNION") return "TransUnion";
  return bureau;
}

function isGenericBoilerplate(text: string | null | undefined): boolean {
  if (!text) return true;
  const low = text.toLowerCase();
  return (
    low.includes("account information, balance, dates, and status are inaccurate") ||
    low.includes("verify every reported field with original documentation") ||
    low.includes("inaccurate / unverifiable reporting") ||
    // Reject self-defeating AI "comparisons" where another bureau AGREES on the same negative mark!
    /\bin the same month\b|\balso (shows|reports|indicates)\b|\bboth (show|report|indicate)\b|\bsame (late|delinquency|status)\b/.test(
      low
    )
  );
}

function normalizeCreditor(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function extractDigits(val: string | null | undefined): string {
  return (val || "").replace(/[^0-9]/g, "");
}

function accountsCanMatch(a: string | null, b: string | null): boolean {
  const da = extractDigits(a);
  const db = extractDigits(b);
  if (!da || !db) return true;
  if (da === db) return true;
  if (da.length >= 4 && db.length >= 4) {
    return da.includes(db) || db.includes(da);
  }
  return false;
}

function openingYearsCompatible(a?: string | null, b?: string | null): boolean {
  const ma = (a || "").match(/(\d{4})/);
  const mb = (b || "").match(/(\d{4})/);
  if (!ma || !mb) return true;
  return ma[1] === mb[1];
}

function isSameMonthNormalized(d1: string, d2: string): boolean {
  const m1 = d1.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const m2 = d2.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m1 || !m2) return false;
  if (parseInt(m1[1], 10) !== parseInt(m2[1], 10)) return false;
  if (m1[3] !== m2[3]) return false;
  return parseInt(m1[2], 10) === 1 || parseInt(m2[2], 10) === 1;
}

function isDelinquentCategory(category: string, statusText: string | null): boolean {
  if (category === "CHARGE_OFF" || category === "COLLECTION" || category === "REPOSSESSION") {
    return true;
  }
  const st = (statusText || "").toLowerCase();
  return /charge[\s-]?off|collection|delinquent|past due|derogatory|repossession/.test(st);
}

function findCrossBureauContradictions(
  item: LetterItemFact,
  allClientItems: LetterItemFact[],
  scope: "STATUS" | "BALANCE" | "DATES" | "PAYMENT_HISTORY" | "ALL"
): string[] {
  if (item.category === "HARD_INQUIRY") return [];
  const norm = normalizeCreditor(item.creditorName);

  const rawSiblings = allClientItems.filter(
    (other) =>
      other.id !== item.id &&
      other.bureau !== item.bureau &&
      other.category !== "HARD_INQUIRY" &&
      (!item.reportId || !other.reportId || item.reportId === other.reportId) &&
      normalizeCreditor(other.creditorName) === norm &&
      accountsCanMatch(item.accountNumber, other.accountNumber) &&
      openingYearsCompatible(item.dateOpened, other.dateOpened)
  );

  const byBureau = new Map<string, LetterItemFact>();
  for (const s of rawSiblings) {
    if (!byBureau.has(s.bureau)) byBureau.set(s.bureau, s);
  }
  if (byBureau.size === 0) return [];

  const curB = bureauDisplayName(item.bureau);
  const diffs: string[] = [];

  for (const sib of byBureau.values()) {
    const sibB = bureauDisplayName(sib.bureau);

    if (scope === "STATUS" || scope === "ALL") {
      if (
        item.statusText &&
        sib.statusText &&
        item.statusText.toLowerCase() !== sib.statusText.toLowerCase()
      ) {
        diffs.push(
          `${curB} reports Account Status as "${item.statusText}", whereas ${sibB} reports "${sib.statusText}".`
        );
      }
    }

    if (scope === "DATES" || scope === "STATUS" || scope === "ALL") {
      if (
        item.dateOpened &&
        sib.dateOpened &&
        item.dateOpened !== sib.dateOpened &&
        !isSameMonthNormalized(item.dateOpened, sib.dateOpened)
      ) {
        diffs.push(
          `${curB} reports Date Opened as ${item.dateOpened}, whereas ${sibB} reports ${sib.dateOpened}.`
        );
      }
      if (
        item.dla &&
        sib.dla &&
        item.dla !== sib.dla &&
        !isSameMonthNormalized(item.dla, sib.dla)
      ) {
        diffs.push(
          `${curB} reports Date of Last Activity (DLA) as ${item.dla}, whereas ${sibB} reports ${sib.dla}.`
        );
      }
      if (
        item.dofd &&
        sib.dofd &&
        item.dofd !== sib.dofd &&
        !isSameMonthNormalized(item.dofd, sib.dofd)
      ) {
        diffs.push(
          `${curB} reports Date of First Delinquency (DOFD) as ${item.dofd}, whereas ${sibB} reports ${sib.dofd}.`
        );
      }
      if (
        item.lastPaymentDate &&
        sib.lastPaymentDate &&
        item.lastPaymentDate !== sib.lastPaymentDate &&
        !isSameMonthNormalized(item.lastPaymentDate, sib.lastPaymentDate)
      ) {
        diffs.push(
          `${curB} reports Last Payment Date as ${item.lastPaymentDate}, whereas ${sibB} reports ${sib.lastPaymentDate}.`
        );
      }
    }

    if (scope === "BALANCE" || scope === "ALL") {
      if (item.balance && sib.balance && item.balance !== sib.balance) {
        diffs.push(
          `${curB} reports Balance as ${item.balance}, whereas ${sibB} reports ${sib.balance}.`
        );
      }
    }
  }

  return Array.from(new Set(diffs));
}

function buildEvidenceList(docs: LetterDocInfo[], bureauCount: number): string {
  const docLabels: Record<string, string> = {
    ID_FRONT: "Government-issued Photo Identification (front)",
    ID_BACK: "Government-issued Photo Identification (back)",
    PROOF_OF_ADDRESS: "Proof of Current Residential Address (utility bill/statement)",
    SSN_CARD: "Social Security Number Verification Document",
  };
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const d of docs) {
    if (d.type === "SIGNATURE" || d.type === "POA") continue;
    const label = docLabels[d.type];
    if (!label || seen.has(label)) continue;
    seen.add(label);
    lines.push(`- ${label}`);
  }
  const reportLabel = bureauCount >= 3 ? "Three-Bureau " : "";
  lines.push(
    `- ${reportLabel}Consumer Credit Report excerpts documenting the exact reported fields cited above.`
  );
  return lines.join("\n");
}

function buildLegalBasis(templateCode: string, isDelinquent: boolean): string {
  if (templateCode === "MASTER_P06" || templateCode === "MASTER_P12") {
    return "FCRA § 611 (15 U.S.C. § 1681i — reasonable reinvestigation), FCRA § 605(c) (15 U.S.C. § 1681c(c) — lawful reporting period), and FCRA § 623(a)(5) (15 U.S.C. § 1681s-2(a)(5) — accurate DOFD reporting).";
  }
  if (templateCode === "MASTER_P09" || templateCode === "INQUIRIES_R1") {
    return "FCRA § 604 (15 U.S.C. § 1681b — permissible purpose required) and FCRA § 611 (15 U.S.C. § 1681i — reasonable reinvestigation).";
  }
  if (templateCode === "MASTER_P11") {
    return "FCRA § 605B (15 U.S.C. § 1681c-2 — identity theft blocking) and FCRA § 611 (15 U.S.C. § 1681i).";
  }
  if (templateCode === "MASTER_P14") {
    return "Truth in Lending Act (15 U.S.C. § 1642), Regulation Z (12 C.F.R. § 1026.12(a)), and FCRA § 611 (15 U.S.C. § 1681i).";
  }
  if (templateCode === "MASTER_S03") {
    return "FCRA § 611(a)(7) (15 U.S.C. § 1681i(a)(7) — description of reinvestigation procedure within 15 days).";
  }
  if (isDelinquent) {
    return "FCRA § 611 (15 U.S.C. § 1681i — reasonable reinvestigation), FCRA § 623 (15 U.S.C. § 1681s-2 — furnisher accuracy duties), and FCRA § 605(c) (15 U.S.C. § 1681c(c) — DOFD reporting period).";
  }
  return "FCRA § 611 (15 U.S.C. § 1681i — reasonable reinvestigation of inaccurate or incomplete information) and FCRA § 623 (15 U.S.C. § 1681s-2 — furnisher accuracy duties).";
}

function parseStatusDetails(statusText?: string | null): {
  primaryStatus: string | null;
  closedDate: string | null;
  paymentStatus: string | null;
  late30: number | null;
  late60: number | null;
  late90: number | null;
  remarks: string | null;
} {
  if (!statusText) {
    return {
      primaryStatus: null,
      closedDate: null,
      paymentStatus: null,
      late30: null,
      late60: null,
      late90: null,
      remarks: null,
    };
  }
  const parts = statusText
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);

  let primaryStatus: string | null = null;
  let closedDate: string | null = null;
  let paymentStatus: string | null = null;
  let late30: number | null = null;
  let late60: number | null = null;
  let late90: number | null = null;
  const remarkBits: string[] = [];

  for (const part of parts) {
    const closedM = part.match(/^closed\s*\(([^)]+)\)/i);
    const payM = part.match(/^payment\s*status\s*:\s*(.+)$/i);
    const lateM = part.match(/30d\s*:\s*(\d+).*60d\s*:\s*(\d+).*90d\s*:\s*(\d+)/i);
    if (closedM) {
      closedDate = closedM[1].trim();
      if (!primaryStatus) primaryStatus = "Closed";
    } else if (payM) {
      paymentStatus = payM[1].trim();
    } else if (lateM) {
      late30 = parseInt(lateM[1], 10);
      late60 = parseInt(lateM[2], 10);
      late90 = parseInt(lateM[3], 10);
    } else if (!primaryStatus && part.length <= 32) {
      primaryStatus = part;
    } else {
      const cleanedRemark = part.replace(/^remarks\s*:\s*/i, "").trim();
      if (cleanedRemark) remarkBits.push(cleanedRemark);
    }
  }

  return {
    primaryStatus,
    closedDate,
    paymentStatus,
    late30,
    late60,
    late90,
    remarks: remarkBits.length > 0 ? remarkBits.join("; ") : null,
  };
}

function buildAccountIdentificationBlock(
  groupItems: LetterItemFact[],
  bLabel: string
): string {
  return groupItems
    .map((it) => {
      const parsed = parseStatusDetails(it.statusText);
      const lines: string[] = [`- Furnisher: ${it.creditorName}`];
      if (it.accountNumber) lines.push(`- Account Number: ${it.accountNumber}`);
      if (parsed.primaryStatus) {
        lines.push(`- ${bLabel} Reported Status: ${parsed.primaryStatus}`);
      } else if (it.statusText) {
        lines.push(`- ${bLabel} Reported Status: ${it.statusText}`);
      }
      if (parsed.closedDate) lines.push(`- Reported Closure Date: ${parsed.closedDate}`);
      if (it.lastPaymentDate) lines.push(`- Reported Last Payment Date: ${it.lastPaymentDate}`);
      if (it.dla && it.dla !== it.lastPaymentDate) lines.push(`- Reported Date of Last Activity (DLA): ${it.dla}`);
      if (parsed.paymentStatus) lines.push(`- Payment Status: ${parsed.paymentStatus}`);
      if (parsed.late30 !== null && parsed.late60 !== null && parsed.late90 !== null) {
        lines.push(
          `- Reported Delinquency Counters: 30d: ${parsed.late30} | 60d: ${parsed.late60} | 90d: ${parsed.late90}`
        );
      }
      if (parsed.remarks) lines.push(`- Remarks: ${parsed.remarks}`);
      if (it.balance) lines.push(`- Reported Balance: ${it.balance}`);
      if (it.dateOpened) lines.push(`- Date Opened: ${it.dateOpened}`);
      if (it.dofd) lines.push(`- Reported DOFD: ${it.dofd}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

export type LetterTargetEntity = "CRA" | "FURNISHER" | "DEBT_COLLECTOR" | "REGULATOR";

function buildApplicableLawBullets(
  templateCode: string,
  isDelinquent: boolean,
  targetEntity: LetterTargetEntity = "CRA"
): string[] {
  if (targetEntity === "DEBT_COLLECTOR") {
    return [
      "- FDCPA § 809(b), 15 U.S.C. § 1692g(b): Verification of the debt and cessation of collection until verification is provided.",
      "- FCRA § 623(a)(1), 15 U.S.C. § 1681s-2(a)(1): Duty of furnishers to provide accurate information.",
      "- FCRA § 623(a)(8), 15 U.S.C. § 1681s-2(a)(8): Direct dispute investigation by furnishers.",
    ];
  }
  if (targetEntity === "FURNISHER") {
    return [
      "- FCRA § 623(a)(8), 15 U.S.C. § 1681s-2(a)(8): Direct dispute investigation by furnishers.",
      "- 12 C.F.R. § 1022.43: Procedures for direct disputes.",
      "- FCRA § 623(a)(1), 15 U.S.C. § 1681s-2(a)(1): Duty to provide accurate information.",
    ];
  }
  if (targetEntity === "REGULATOR") {
    return [
      "- FCRA § 611, 15 U.S.C. § 1681i: Reinvestigation duties of consumer reporting agencies.",
      "- FCRA § 623, 15 U.S.C. § 1681s-2: Furnisher accuracy and investigation duties.",
      "- 12 C.F.R. § 1022.43: Direct dispute procedures.",
    ];
  }
  if (templateCode === "MASTER_P09" || templateCode === "INQUIRIES_R1" || templateCode === "PRO_A06_R1") {
    return [
      "- FCRA § 604, 15 U.S.C. § 1681b: Permissible purpose required to obtain a consumer credit report.",
      "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
      "- FCRA § 611(a)(5), 15 U.S.C. § 1681i(a)(5): Deletion of any inquiry that cannot be verified as having a permissible purpose.",
    ];
  }
  if (templateCode === "MASTER_P11" || templateCode === "PRO_A02_R1") {
    return [
      "- FCRA § 605B, 15 U.S.C. § 1681c-2: Blocking of information resulting from identity theft.",
      "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
    ];
  }
  if (templateCode === "MASTER_S03" || templateCode === "PRO_R2_MOV") {
    return [
      "- FCRA § 611(a)(7), 15 U.S.C. § 1681i(a)(7): Written description of the reinvestigation procedure within 15 days of request.",
      "- FCRA § 611(a)(5), 15 U.S.C. § 1681i(a)(5): Modification or deletion of unverifiable or inaccurate items.",
    ];
  }
  const bullets = [
    "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
    "- FCRA § 611(a)(5), 15 U.S.C. § 1681i(a)(5): Correction or deletion of information found to be inaccurate, incomplete, or unverifiable.",
  ];
  if (isDelinquent || templateCode === "MASTER_P06" || templateCode === "MASTER_P07" || templateCode.startsWith("PRO_C07") || templateCode.startsWith("PRO_D01")) {
    bullets.push(
      "- FCRA § 605(c), 15 U.S.C. § 1681c(c): Calculation of the reporting period for qualifying delinquent accounts."
    );
  }
  return bullets;
}

function toRoman(n: number): string {
  return ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"][n - 1] || String(n);
}

/**
 * Builds every dispute item in executive legal Roman-numeral format:
 * Account Identification -> I. Conflicting Dates / Disputed Fields -> II. Delinquency Counters & Monthly History
 * -> III. Charge-Off Chronology -> IV. DOFD & Reporting Period -> V. Applicable Federal Law -> VI. Specific Requested Action.
 */
export function buildPrecisionLetterFields(opts: {
  templateCode: string;
  bureau: string;
  groupItems: LetterItemFact[];
  allClientItems: LetterItemFact[];
  clientName: string;
  clientAddress: string;
  clientSsn4: string;
  clientDob: string;
  todayStr: string;
  docs: LetterDocInfo[];
  previousDisputeDate?: string | null;
  targetEntity?: LetterTargetEntity;
}): Record<string, string> {
  const {
    templateCode,
    bureau,
    groupItems,
    allClientItems,
    clientName,
    clientAddress,
    clientSsn4,
    clientDob,
    todayStr,
    docs,
    previousDisputeDate,
    targetEntity = "CRA",
  } = opts;

  const bInfo = BUREAU_INFO[bureau] || {
    name: bureau,
    address: "Address on file",
    short: bureau,
  };
  const bLabel = bureauDisplayName(bureau);
  const primary = groupItems[0];
  const bureauCount = new Set(allClientItems.map((i) => i.bureau)).size;
  const evidenceList = buildEvidenceList(docs, bureauCount);
  const accountsList = buildAccountIdentificationBlock(groupItems, bLabel);

  const reportedLines: string[] = [];
  const structuredDisputeBlocks: string[] = [];
  const correctLines: string[] = [];

  for (const it of groupItems) {
    const acctRef = `${it.creditorName}${it.accountNumber ? ` (Account #${it.accountNumber})` : ""}`;
    const parsed = parseStatusDetails(it.statusText);
    let customReason =
      !isGenericBoilerplate(it.reason) && it.reason ? it.reason.trim() : null;
    if (customReason && /settlement/i.test(customReason)) {
      const peerBureaus = ["EXPERIAN", "EQUIFAX", "TRANSUNION"].filter((b) => b !== it.bureau);
      for (const pb of peerBureaus) {
        const pbName = bureauDisplayName(pb);
        if (!new RegExp(pbName, "i").test(customReason)) continue;
        const peerMatch = allClientItems.find(
          (other) =>
            other.bureau === pb &&
            normalizeCreditor(other.creditorName) === normalizeCreditor(it.creditorName) &&
            accountsCanMatch(it.accountNumber, other.accountNumber) &&
            openingYearsCompatible(it.dateOpened, other.dateOpened)
        );
        if (!peerMatch || !/settle/i.test(peerMatch.statusText || "")) {
          customReason = customReason
            .replace(/,?\s*and\s+settlement\s+(?:information|remarks|status)/gi, "")
            .replace(/,?\s*settlement\s+(?:information|remarks|status)\s+and\s+/gi, ", ")
            .replace(/,\s+opening\s+date\s+but/gi, " and opening date, but")
            .replace(/\s{2,}/g, " ")
            .trim();
        }
      }
    }
    const customInstr =
      !isGenericBoilerplate(it.instruction) && it.instruction
        ? it.instruction.trim()
        : null;
    const delinquent = isDelinquentCategory(it.category, it.statusText);
    const isChargeOff =
      it.category === "CHARGE_OFF" ||
      /charge[\s-]?off/i.test(it.statusText || "") ||
      templateCode === "MASTER_P07" ||
      templateCode.startsWith("PRO_C07");
    const hasSettledOrZeroBal =
      /settlement|settled|paid charge[\s-]?off/i.test(it.statusText || "") ||
      /^\$?0(\.00)?$/.test((it.balance || "").trim());
    const hasLateCounters =
      (parsed.late30 ?? 0) > 0 || (parsed.late60 ?? 0) > 0 || (parsed.late90 ?? 0) > 0;

    const scope: "STATUS" | "BALANCE" | "DATES" | "PAYMENT_HISTORY" | "ALL" =
      templateCode === "MASTER_P10"
        ? "STATUS"
        : templateCode === "MASTER_P04"
          ? "BALANCE"
          : templateCode === "MASTER_P05" || templateCode === "MASTER_P06"
            ? "DATES"
            : "ALL";

    const diffs = findCrossBureauContradictions(it, allClientItems, scope);
    const customLow = (customReason || "").toLowerCase();
    const extraDiffs = diffs.filter((d) => {
      if (/account status/i.test(d) && /(account status|derogatory|closed date|paid)/i.test(customLow) && /(experian|equifax|transunion)/i.test(customLow)) return false;
      if (/last payment date/i.test(d) && /last payment/i.test(customLow)) return false;
      if (/date opened/i.test(d) && /date opened/i.test(customLow)) return false;
      if (/date of last activity/i.test(d) && /(dla|last activity)/i.test(customLow)) return false;
      if (/balance/i.test(d) && /balance/i.test(customLow)) return false;
      return true;
    });

    const sections: string[] = [];
    let secNum = 1;
    const requestedFields: string[] = [];

    if (groupItems.length > 1) {
      sections.push(`ACCOUNT UNDER DISPUTE: ${acctRef}`);
    }

    // Section I: Conflicting Dates / Core Reported Discrepancies
    const dateDisputeTitle =
      parsed.closedDate || it.lastPaymentDate || it.dla || /closed date|last payment|dla/i.test(customLow)
        ? "DISPUTE OF CONFLICTING ACCOUNT DATES AND REPORTED FIELDS"
        : it.category === "HARD_INQUIRY"
          ? "DISPUTE OF UNAUTHORIZED HARD INQUIRY"
          : "DISPUTE OF INACCURATE REPORTED ACCOUNT INFORMATION";

    const sec1Paragraphs: string[] = [];
    if (customReason) {
      sec1Paragraphs.push(customReason);
    }
    if (extraDiffs.length > 0) {
      sec1Paragraphs.push(extraDiffs.join(" "));
    }
    if (sec1Paragraphs.length === 0) {
      sec1Paragraphs.push(
        `${bLabel} reports ${acctRef} with status "${it.statusText || it.category}"${it.balance ? ` and balance ${it.balance}` : ""}, which requires furnisher-level verification against underlying account records.`
      );
    }
    if (it.category !== "HARD_INQUIRY") {
      sec1Paragraphs.push(
        `The cross-bureau comparison is based on matching creditor names, masked account numbers, and account-opening dates. I request that ${bLabel} verify the identity of the underlying account and independently investigate the disputed information against the records furnished by ${it.creditorName}. I recognize that differences between consumer reporting agencies do not, by themselves, establish an error. However, the conflicting dates and delinquency totals raise specific questions about the accuracy and completeness of ${bLabel}'s reporting.`
      );
      sec1Paragraphs.push(
        `Please reinvestigate these fields against the furnisher's account records and determine the actual verified account dates and status.`
      );
    }
    sections.push(`${toRoman(secNum++)}. ${dateDisputeTitle}\n\n${sec1Paragraphs.join("\n\n")}`);

    if (parsed.closedDate) requestedFields.push(`The reported ${parsed.closedDate} closure date.`);
    if (it.lastPaymentDate) requestedFields.push(`The reported ${it.lastPaymentDate} last payment date.`);
    if (it.dla && it.dla !== it.lastPaymentDate) requestedFields.push(`The reported ${it.dla} Date of Last Activity (DLA).`);

    // Section II: Delinquency Counters & Monthly Payment History (when applicable)
    if (hasLateCounters || it.category === "LATE_PAYMENT") {
      const counterLines =
        parsed.late30 !== null && parsed.late60 !== null && parsed.late90 !== null
          ? [
              `- 30 days late: ${parsed.late30}`,
              `- 60 days late: ${parsed.late60}`,
              `- 90 days late: ${parsed.late90}`,
            ].join("\n")
          : `- Reported late-payment notation: ${it.statusText || "Late payment reported"}`;

      const sec2Body = [
        `${bLabel} reports the following delinquency counters for ${acctRef}:`,
        counterLines,
        `I dispute whether ${bLabel}'s reported delinquency counters accurately reflect the actual monthly payment history and whether each reported late-payment notation is supported by underlying account records.`,
        [
          "Please specifically investigate:",
          "1. The individual months counted toward the reported 30-day, 60-day, and 90-day delinquency totals.",
          `2. Identify each month included in the reported 90-day delinquency counter and clarify whether it includes months classified as 90, 120, 150, or 180 days past due. Reconcile the aggregate counters with the month-by-month payment history furnished by ${it.creditorName}.`,
          "3. Explain the meaning of any \"U\" or unrated codes under the applicable reporting format and determine whether the underlying payment records support the delinquency classifications assigned to those months.",
        ].join("\n"),
        "Please correct any inaccurate delinquency counters or monthly payment-history entries.",
      ].join("\n\n");

      sections.push(`${toRoman(secNum++)}. DISPUTE OF DELINQUENCY COUNTERS AND MONTHLY PAYMENT HISTORY\n\n${sec2Body}`);
      requestedFields.push("The 30-day, 60-day, and 90-day delinquency counters.");
      requestedFields.push("The monthly payment history supporting those counters.");
    }

    // Section III: Charge-Off Classification & Chronology (when applicable)
    if (isChargeOff) {
      const sec3Paragraphs: string[] = [
        `${bLabel} reports this account with a charge-off classification${parsed.remarks ? ` and remarks "${parsed.remarks}"` : ""}${it.balance ? `, while reporting a balance of ${it.balance}` : ""}.`,
      ];
      if (hasSettledOrZeroBal) {
        sec3Paragraphs.push(
          "I understand that a settled or paid charge-off may legitimately remain on a consumer report with a zero balance. I am not disputing the account solely because the balance is zero or because it was settled."
        );
      }
      sec3Paragraphs.push(
        "I am disputing the accuracy and completeness of the reported charge-off chronology, including whether the charge-off classification, effective charge-off date, closure date, and associated delinquency history accurately reflect the underlying account records.",
        "Please investigate the actual charge-off date and verify that the account's reported status and historical information are consistent with the furnisher's records."
      );
      sections.push(`${toRoman(secNum++)}. DISPUTE OF CHARGE-OFF CLASSIFICATION AND CHRONOLOGY\n\n${sec3Paragraphs.join("\n\n")}`);
      requestedFields.push("The Collection/Chargeoff classification and actual charge-off date.");
    }

    // Section IV: DOFD & Reporting Period (when delinquent & DOFD not displayed or disputed)
    if (delinquent && (!it.dofd || templateCode === "MASTER_P06" || templateCode.startsWith("PRO_D01"))) {
      const sec4Body = [
        it.dofd
          ? `The ${bLabel} report displays a Date of First Delinquency (DOFD) of ${it.dofd}, whose accuracy requires verification against original delinquency records.`
          : `The ${bLabel} report excerpt does not identify the Date of First Delinquency (DOFD).`,
        "The applicable reporting period must be calculated using the date of commencement of the delinquency that immediately preceded the collection or charge-off, as provided by FCRA § 605(c). A subsequent payment or account closure does not, by itself, establish a new Date of First Delinquency.",
        `I therefore dispute the completeness and accuracy of the account's delinquency chronology and request that ${bLabel} investigate the DOFD furnished for this account and determine whether the applicable reporting period has been calculated correctly.`,
      ].join("\n\n");
      sections.push(`${toRoman(secNum++)}. DATE OF FIRST DELINQUENCY AND REPORTING PERIOD\n\n${sec4Body}`);
      requestedFields.push("The Date of First Delinquency and the accuracy of the applicable reporting period.");
    }

    // Section V: Applicable Federal Law
    const lawBullets = buildApplicableLawBullets(templateCode, delinquent, targetEntity);
    sections.push(
      `${toRoman(secNum++)}. APPLICABLE FEDERAL LAW\n\nThis dispute is submitted pursuant to:\n\n${lawBullets.join("\n")}`
    );

    // Section VI: Specific Requested Action
    if (requestedFields.length === 0) {
      requestedFields.push(
        customInstr || `The accuracy and completeness of the disputed ${acctRef} tradeline fields.`
      );
    }
    const numberedFields = requestedFields.map((f, idx) => `${idx + 1}. ${f}`).join("\n");
    const sec6Paragraphs: string[] = [
      `I request that ${bLabel} conduct a reasonable reinvestigation of the following disputed fields:`,
      numberedFields,
      "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please modify or delete the affected information as required by the FCRA.",
    ];
    if (isChargeOff && hasSettledOrZeroBal) {
      sec6Paragraphs.push(
        "The verified settlement information and zero balance should remain accurately reported."
      );
    }
    sec6Paragraphs.push(
      "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension. Please provide the written investigation results and an updated copy of my consumer report. Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information, including the business name, address, and telephone number of any furnisher contacted, if reasonably available."
    );
    sections.push(`${toRoman(secNum++)}. SPECIFIC REQUESTED ACTION\n\n${sec6Paragraphs.join("\n\n")}`);

    reportedLines.push(`- ${acctRef} (${bLabel}): ${it.statusText || it.category}${it.balance ? ` | Balance: ${it.balance}` : ""}`);
    correctLines.push(numberedFields);
    structuredDisputeBlocks.push(sections.join("\n\n"));
  }

  const reportedBlock = reportedLines.join("\n");
  const reasonBlock = structuredDisputeBlocks.join("\n\n");
  const correctBlock = correctLines.join("\n");

  return {
    CLIENT_NAME: clientName.toUpperCase(),
    CLIENT_ADDRESS: clientAddress.toUpperCase(),
    CLIENT_SSN4: clientSsn4 || "XXXX",
    CLIENT_DOB: clientDob || "On file",
    RECIPIENT_NAME: bInfo.name.toUpperCase(),
    RECIPIENT_ADDRESS: bInfo.address.toUpperCase(),
    BUREAU_NAME: bInfo.name.toUpperCase(),
    BUREAU_ADDRESS: bInfo.address.toUpperCase(),
    DATE: todayStr,
    ACCOUNTS_LIST: accountsList,
    CREDITOR_NAME: primary?.creditorName || "Furnisher",
    ACCOUNT_NUMBER_LAST4: (primary?.accountNumber || "XXXX").slice(-4),
    REPORTED_INFORMATION: reportedBlock,
    CORRECT_INFORMATION: correctBlock,
    DISPUTE_REASON: reasonBlock,
    EVIDENCE_LIST: evidenceList,
    PREVIOUS_DISPUTE_DATE: previousDisputeDate || "Prior dispute on file",
    PREVIOUS_RESPONSE_DATE: "Per prior bureau notice",
    PREVIOUS_RESULT:
      "Verified without addressing the specific factual discrepancies itemized below",
    NEW_EVIDENCE: evidenceList,
    REQUESTED_CORRECTION: correctBlock,
    REASON: reasonBlock,
    INSTRUCTION: correctBlock,
  };
}
