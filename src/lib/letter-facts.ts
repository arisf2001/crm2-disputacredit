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
      accountsCanMatch(item.accountNumber, other.accountNumber)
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

function buildEvidenceList(docs: LetterDocInfo[]): string {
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
  lines.push(
    "- Three-Bureau Consumer Credit Report excerpts documenting the exact reported fields cited above."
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

/**
 * Builds every dispute item strictly following the 6-stage professional structure:
 * 1. Report (Reporte)
 * 2. Field Identification (Identificación del campo)
 * 3. Comparison (Comparación)
 * 4. Documentary Verification (Verificación documental)
 * 5. Legal Basis (Fundamento legal)
 * 6. Specific Request (Solicitud específica)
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
  } = opts;

  const bInfo = BUREAU_INFO[bureau] || {
    name: bureau,
    address: "Address on file",
    short: bureau,
  };
  const bLabel = bureauDisplayName(bureau);
  const primary = groupItems[0];
  const evidenceList = buildEvidenceList(docs);
  const docLabelsShort: Record<string, string> = {
    ID_FRONT: "Government-issued Photo ID",
    ID_BACK: "Photo ID (back)",
    PROOF_OF_ADDRESS: "Proof of Current Address",
    SSN_CARD: "SSN Verification Document",
  };
  const docSummary =
    Array.from(
      new Set(
        docs
          .filter((d) => d.type !== "SIGNATURE" && d.type !== "POA")
          .map((d) => docLabelsShort[d.type])
          .filter(Boolean)
      )
    ).join(", ") || "Identity and address verification enclosed";

  const accountsList = groupItems
    .map((it) => {
      const parts = [
        `${it.creditorName}`,
        it.accountNumber ? `Account #: ${it.accountNumber}` : null,
        `Bureau: ${bLabel}`,
        it.statusText ? `Reported Status: ${it.statusText}` : null,
        it.dateOpened ? `Date Opened: ${it.dateOpened}` : null,
        it.dla ? `DLA: ${it.dla}` : null,
        it.dofd ? `DOFD: ${it.dofd}` : null,
        it.balance ? `Reported Balance: ${it.balance}` : null,
      ].filter(Boolean);
      return `- ${parts.join(" | ")}`;
    })
    .join("\n");

  const reportedLines: string[] = [];
  const structuredDisputeBlocks: string[] = [];
  const correctLines: string[] = [];

  for (const it of groupItems) {
    const acctRef = `${it.creditorName}${it.accountNumber ? ` (Account #${it.accountNumber})` : ""}`;
    const customReason =
      !isGenericBoilerplate(it.reason) && it.reason ? it.reason.trim() : null;
    const customInstr =
      !isGenericBoilerplate(it.instruction) && it.instruction
        ? it.instruction.trim()
        : null;
    const delinquent = isDelinquentCategory(it.category, it.statusText);

    let scope: "STATUS" | "BALANCE" | "DATES" | "PAYMENT_HISTORY" | "ALL" = "ALL";
    let fieldLabel = "Account Tradeline Fields";
    let fieldValue = "";
    let defaultRequest = "";

    if (templateCode === "MASTER_P10") {
      scope = "STATUS";
      fieldLabel = "Account Status & Closure/Open Dates";
      const dateBits = [
        it.dateOpened ? `Date Opened: ${it.dateOpened}` : null,
        it.dla ? `DLA: ${it.dla}` : null,
        it.lastPaymentDate ? `Last Payment: ${it.lastPaymentDate}` : null,
      ]
        .filter(Boolean)
        .join("; ");
      fieldValue = `Status: "${it.statusText || "Closed / Derogatory"}"${dateBits ? ` (${dateBits})` : ""}`;
      defaultRequest = `Update the Account Status and closure/open date fields for ${acctRef} on ${bLabel} to reflect verified accurate records, or delete the unverified status notation under 15 U.S.C. §1681i(a)(5)(A), and provide written results with an updated report within 30 days.`;
    } else if (templateCode === "MASTER_P04") {
      scope = "BALANCE";
      fieldLabel = "Reported Account Balance";
      fieldValue = `Reported Balance: ${it.balance || "unverified amount"}`;
      defaultRequest = `Verify the itemized balance calculation (principal, payments, credits, fees) for ${acctRef} on ${bLabel} and correct the Reported Balance field, or delete the unverified balance under 15 U.S.C. §1681i(a)(5)(A).`;
    } else if (templateCode === "MASTER_P05") {
      scope = "DATES";
      fieldLabel = "Monthly Payment History & Late-Payment Notations";
      fieldValue = `Status/Late History: "${it.statusText || "Late payment notation"}"${it.lastPaymentDate ? `; Last Payment: ${it.lastPaymentDate}` : ""}${it.dla ? `; DLA: ${it.dla}` : ""}`;
      defaultRequest = `Reinvestigate the specific monthly payment status codes and late-payment notations for ${acctRef} on ${bLabel}; correct or remove any late-payment entry that cannot be verified as accurate and complete under 15 U.S.C. §1681i(a)(5)(A).`;
    } else if (templateCode === "MASTER_P06") {
      scope = "DATES";
      fieldLabel = "Date of First Delinquency (DOFD)";
      fieldValue = `DOFD: ${it.dofd || "Omitted / Not reported"}${it.dateOpened ? `; Date Opened: ${it.dateOpened}` : ""}${it.dla ? `; DLA: ${it.dla}` : ""}`;
      defaultRequest = `Verify and accurately report the original DOFD for ${acctRef} on ${bLabel} without re-aging under 15 U.S.C. §1681c(c) and §1681s-2(a)(5), or delete the tradeline if the lawful DOFD cannot be verified.`;
    } else if (templateCode === "MASTER_P07" || templateCode === "MASTER_P08") {
      scope = "ALL";
      fieldLabel =
        templateCode === "MASTER_P07"
          ? "Charge-Off Status, Balance & Delinquency Dates"
          : "Collection Account Attribution, Balance & Dates";
      fieldValue = [
        `Status: "${it.statusText || it.category}"`,
        `Balance: ${it.balance || "not listed"}`,
        it.dateOpened ? `Date Opened: ${it.dateOpened}` : null,
        it.dofd ? `DOFD: ${it.dofd}` : delinquent ? "DOFD: Not reported" : null,
        it.dla ? `DLA: ${it.dla}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
      defaultRequest = `Reinvestigate each itemized field (${fieldValue}) for ${acctRef} with the furnisher under 15 U.S.C. §1681i; correct any inaccurate field with verifiable documentation or delete the tradeline in full under 15 U.S.C. §1681i(a)(5)(A).`;
    } else {
      scope = "ALL";
      fieldLabel = "Disputed Account Information";
      fieldValue =
        [
          it.statusText ? `Status: "${it.statusText}"` : null,
          it.balance ? `Balance: ${it.balance}` : null,
          it.dateOpened ? `Date Opened: ${it.dateOpened}` : null,
          it.dla ? `DLA: ${it.dla}` : null,
          it.dofd ? `DOFD: ${it.dofd}` : null,
        ]
          .filter(Boolean)
          .join(" | ") || "As reported on consumer file";
      defaultRequest = `Conduct a reasonable reinvestigation of ${acctRef} on ${bLabel} under 15 U.S.C. §1681i and correct or delete any field that cannot be verified as accurate and complete.`;
    }

    const diffs = findCrossBureauContradictions(it, allClientItems, scope);
    const comparisonParts: string[] = [];
    if (customReason) comparisonParts.push(customReason);
    const customLow = (customReason || "").toLowerCase();
    for (const d of diffs) {
      // Avoid repeating a bureau/field comparison already stated in customReason
      const mentionsSame =
        (/account status/i.test(d) && /(account status|derogatory|closed date|paid)/i.test(customLow) && /(experian|equifax|transunion)/i.test(customLow)) ||
        (/last payment date/i.test(d) && /last payment/i.test(customLow)) ||
        (/date opened/i.test(d) && /date opened/i.test(customLow)) ||
        (/date of last activity/i.test(d) && /(dla|last activity)/i.test(customLow)) ||
        (/balance/i.test(d) && /balance/i.test(customLow));
      if (!mentionsSame) {
        comparisonParts.push(d);
      }
    }
    if (
      !it.dofd &&
      delinquent &&
      !/dofd|date of first delinquency/i.test(customLow) &&
      (templateCode === "MASTER_P06" ||
        templateCode === "MASTER_P07" ||
        templateCode === "MASTER_P08" ||
        templateCode.startsWith("PRO_C07") ||
        templateCode.startsWith("PRO_D01"))
    ) {
      comparisonParts.push(
        `The consumer report view does not display a Date of First Delinquency (DOFD); while omission from a consumer view does not by itself prove an inaccurate DOFD, I request verification of the exact DOFD on file to confirm compliance with 15 U.S.C. § 1681c(c).`
      );
    }
    const comparisonText =
      comparisonParts.length > 0
        ? comparisonParts.join(" ")
        : `The reported ${fieldLabel.toLowerCase()} on ${bLabel} does not align with verified account records and requires furnisher-level verification.`;

    const legalBasis = buildLegalBasis(templateCode, delinquent);
    const specificRequest = customInstr || defaultRequest;

    reportedLines.push(`- ${acctRef} (${bLabel} Report): ${fieldLabel} — ${fieldValue}.`);
    correctLines.push(`- ${acctRef}: ${specificRequest}`);

    // Exact 6-stage structured block:
    // Reporte -> Identificación del campo -> Comparación -> Verificación documental -> Fundamento legal -> Solicitud específica
    structuredDisputeBlocks.push(
      [
        `ACCOUNT: ${acctRef}`,
        `1. Report Source: ${bLabel} Consumer Credit File (${todayStr}).`,
        `2. Disputed Field Identified: ${fieldLabel} — ${fieldValue}.`,
        `3. Comparison / Factual Discrepancy: ${comparisonText}`,
        `4. Documentary Verification: Consumer credit report excerpts and identity/address documentation enclosed (${docSummary}).`,
        `5. Legal Basis: ${legalBasis}`,
        `6. Specific Request: ${specificRequest}`,
      ].join("\n")
    );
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
