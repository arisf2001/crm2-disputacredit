import { BUREAU_INFO } from "./format";

export interface LetterItemFact {
  id: string;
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
    low.includes("inaccurate / unverifiable reporting")
  );
}

function normalizeCreditor(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Finds real cross-bureau factual contradictions for the same creditor
 * using ONLY data extracted from the client's credit report (never inventing facts).
 */
function findCrossBureauContradictions(
  item: LetterItemFact,
  allClientItems: LetterItemFact[],
  scope: "STATUS" | "BALANCE" | "DATES" | "PAYMENT_HISTORY" | "ALL"
): string[] {
  const norm = normalizeCreditor(item.creditorName);
  const siblings = allClientItems.filter(
    (other) =>
      other.id !== item.id &&
      other.bureau !== item.bureau &&
      normalizeCreditor(other.creditorName) === norm
  );
  if (siblings.length === 0) return [];

  const curB = bureauDisplayName(item.bureau);
  const diffs: string[] = [];

  for (const sib of siblings) {
    const sibB = bureauDisplayName(sib.bureau);

    if (scope === "STATUS" || scope === "ALL") {
      if (item.statusText && sib.statusText && item.statusText.toLowerCase() !== sib.statusText.toLowerCase()) {
        diffs.push(
          `Account Status discrepancy: ${curB} reports "${item.statusText}", whereas ${sibB} reports "${sib.statusText}".`
        );
      }
      if (item.accountNumber && sib.accountNumber && item.accountNumber !== sib.accountNumber) {
        diffs.push(
          `Account Number discrepancy: ${curB} reports "${item.accountNumber}", whereas ${sibB} reports "${sib.accountNumber}".`
        );
      }
    }

    if (scope === "DATES" || scope === "STATUS" || scope === "ALL") {
      if (item.dateOpened && sib.dateOpened && item.dateOpened !== sib.dateOpened) {
        diffs.push(
          `Date Opened discrepancy: ${curB} reports ${item.dateOpened}, whereas ${sibB} reports ${sib.dateOpened}.`
        );
      }
      if (item.dla && sib.dla && item.dla !== sib.dla) {
        diffs.push(
          `Date of Last Activity (DLA) discrepancy: ${curB} reports ${item.dla}, whereas ${sibB} reports ${sib.dla}.`
        );
      }
      if (item.dofd && sib.dofd && item.dofd !== sib.dofd) {
        diffs.push(
          `Date of First Delinquency (DOFD) discrepancy: ${curB} reports ${item.dofd}, whereas ${sibB} reports ${sib.dofd}.`
        );
      }
      if (item.lastPaymentDate && sib.lastPaymentDate && item.lastPaymentDate !== sib.lastPaymentDate) {
        diffs.push(
          `Last Payment Date discrepancy: ${curB} reports ${item.lastPaymentDate}, whereas ${sibB} reports ${sib.lastPaymentDate}.`
        );
      }
    }

    if (scope === "BALANCE" || scope === "ALL") {
      if (item.balance && sib.balance && item.balance !== sib.balance) {
        diffs.push(
          `Reported Balance discrepancy: ${curB} reports ${item.balance}, whereas ${sibB} reports ${sib.balance}.`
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
    POA: "Signed Power of Attorney / Authorization",
  };
  const lines: string[] = [];
  for (const d of docs) {
    if (d.type === "SIGNATURE") continue;
    const label = docLabels[d.type] || d.type;
    lines.push(`- ${label} (${d.fileName})`);
  }
  lines.push("- Relevant Three-Bureau Consumer Credit Report excerpts documenting the reported fields cited above.");
  return lines.join("\n");
}

/**
 * Builds individualized, template-scoped legal placeholders for Master & standard letters.
 * Strictly separates disputed fields according to the template's heading, cites exact
 * bureau-reported values, highlights verifiable cross-bureau contradictions, lists
 * actual enclosed evidence, and states a concrete FCRA §1681i correction request.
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

  const accountsList = groupItems
    .map((it) => {
      const parts = [
        `${it.creditorName}`,
        it.accountNumber ? `Account #: ${it.accountNumber}` : null,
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
  const reasonLines: string[] = [];
  const correctLines: string[] = [];

  for (const it of groupItems) {
    const acctRef = `${it.creditorName}${it.accountNumber ? ` (Account #${it.accountNumber})` : ""}`;
    const customReason = !isGenericBoilerplate(it.reason) && it.reason ? it.reason.trim() : null;
    const customInstr = !isGenericBoilerplate(it.instruction) && it.instruction ? it.instruction.trim() : null;

    if (templateCode === "MASTER_P10") {
      // Strictly scoped to ACCOUNT STATUS & OPEN/CLOSED DATES
      const statusVal = it.statusText || "Closed / Derogatory status notation";
      const dateBits = [
        it.dateOpened ? `Date Opened: ${it.dateOpened}` : null,
        it.dla ? `Date of Last Activity: ${it.dla}` : null,
        it.lastPaymentDate ? `Last Payment: ${it.lastPaymentDate}` : null,
      ]
        .filter(Boolean)
        .join("; ");
      reportedLines.push(
        `- ${acctRef} on ${bLabel}: Account Status reported as "${statusVal}"${dateBits ? ` (${dateBits})` : ""}.`
      );

      const diffs = findCrossBureauContradictions(it, allClientItems, "STATUS");
      const specifics: string[] = [];
      if (customReason) specifics.push(customReason);
      if (diffs.length > 0) specifics.push(...diffs);
      if (specifics.length === 0) {
        specifics.push(
          `${bLabel} reports this closed account with status "${statusVal}" without accurately reflecting the verified closure standing, applicable open/closure dates${dateBits ? ` (${dateBits})` : ""}, and zero-liability status.`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);

      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Conduct a reasonable reinvestigation under 15 U.S.C. §1681i(a)(1), update the Account Status and closure/open date fields on ${bLabel} to accurately reflect the verified closed standing, or delete any unverified derogatory status notation under 15 U.S.C. §1681i(a)(5)(A).`
      );
    } else if (templateCode === "MASTER_P04") {
      // Strictly scoped to BALANCE
      reportedLines.push(
        `- ${acctRef} on ${bLabel}: Reported Balance is ${it.balance || "unverified amount"}.`
      );
      const diffs = findCrossBureauContradictions(it, allClientItems, "BALANCE");
      const specifics = [
        ...(customReason ? [customReason] : []),
        ...diffs,
      ];
      if (specifics.length === 0) {
        specifics.push(
          `The reported balance (${it.balance || "listed amount"}) on ${bLabel} is not substantiated by an itemized accounting of principal, payments, credits, and adjustments.`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);
      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Verify the exact balance calculation with the furnisher and correct the Reported Balance field on ${bLabel}, or delete the unverified balance entry under 15 U.S.C. §1681i(a)(5)(A).`
      );
    } else if (templateCode === "MASTER_P05") {
      // Strictly scoped to PAYMENT HISTORY
      reportedLines.push(
        `- ${acctRef} on ${bLabel}: Payment history includes derogatory/late-payment notations (Status: "${it.statusText || "Derogatory"}"; Last Payment: ${it.lastPaymentDate || "not specified"}; DLA: ${it.dla || "not specified"}).`
      );
      const diffs = findCrossBureauContradictions(it, allClientItems, "DATES");
      const specifics = [...(customReason ? [customReason] : []), ...diffs];
      if (specifics.length === 0) {
        specifics.push(
          `The monthly payment history and late-payment notations reported by ${bLabel} contain unverified delinquency entries inconsistent with the actual payment record.`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);
      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Reinvestigate the specific monthly payment history codes and payment dates on ${bLabel}; remove or correct any late-payment notation that cannot be verified as accurate and complete.`
      );
    } else if (templateCode === "MASTER_P06") {
      // Strictly scoped to DOFD / RE-AGING
      reportedLines.push(
        `- ${acctRef} on ${bLabel}: DOFD reported as ${it.dofd || "missing/omitted"} (Date Opened: ${it.dateOpened || "not specified"}; DLA: ${it.dla || "not specified"}).`
      );
      const diffs = findCrossBureauContradictions(it, allClientItems, "DATES");
      const specifics = [...(customReason ? [customReason] : []), ...diffs];
      if (specifics.length === 0) {
        specifics.push(
          `The Date of First Delinquency (DOFD) reported or omitted on ${bLabel} does not accurately establish the statutory 7-year reporting commencement date under 15 U.S.C. §1681c(c) and §1681s-2(a)(5).`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);
      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Verify and report the exact original DOFD on ${bLabel} without re-aging, or delete the tradeline if the lawful DOFD cannot be verified.`
      );
    } else if (templateCode === "MASTER_P07" || templateCode === "MASTER_P08") {
      // CHARGE-OFF (P07) or COLLECTION (P08) — individualized key fields
      const fields = [
        `Status: "${it.statusText || it.category}"`,
        `Balance: ${it.balance || "not listed"}`,
        it.dateOpened ? `Date Opened: ${it.dateOpened}` : "Date Opened: not reported",
        it.dofd ? `DOFD: ${it.dofd}` : "DOFD: not reported",
        it.dla ? `DLA: ${it.dla}` : null,
        it.lastPaymentDate ? `Last Payment: ${it.lastPaymentDate}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
      reportedLines.push(`- ${acctRef} on ${bLabel}: ${fields}.`);

      const diffs = findCrossBureauContradictions(it, allClientItems, "ALL");
      const specifics: string[] = [];
      if (customReason) specifics.push(customReason);
      if (diffs.length > 0) specifics.push(...diffs);
      if (!it.dofd) {
        specifics.push(
          `${bLabel} omits a verified Date of First Delinquency (DOFD) required to validate the permissible reporting period under 15 U.S.C. §1681c(c).`
        );
      }
      if (specifics.length === 0) {
        specifics.push(
          `The ${templateCode === "MASTER_P07" ? "charge-off" : "collection"} fields reported by ${bLabel} (${fields}) are incomplete or inconsistent with verifiable account records.`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);
      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Reinvestigate each itemized field (${fields}) with the furnisher under 15 U.S.C. §1681i; correct any inaccurate field with documented verification or delete the tradeline in full under 15 U.S.C. §1681i(a)(5)(A).`
      );
    } else {
      // All other templates (P01-P03, P09, P11-P15, S01-S06)
      const fields = [
        it.statusText ? `Status: "${it.statusText}"` : null,
        it.balance ? `Balance: ${it.balance}` : null,
        it.dateOpened ? `Opened: ${it.dateOpened}` : null,
        it.dofd ? `DOFD: ${it.dofd}` : null,
        it.dla ? `DLA: ${it.dla}` : null,
      ]
        .filter(Boolean)
        .join(" | ");
      reportedLines.push(`- ${acctRef} on ${bLabel}: ${fields || "As reported on consumer file"}.`);
      const diffs = findCrossBureauContradictions(it, allClientItems, "ALL");
      const specifics = [...(customReason ? [customReason] : []), ...diffs];
      if (specifics.length === 0) {
        specifics.push(
          `The reported entry for ${acctRef} on ${bLabel} (${fields || "listed tradeline"}) is inaccurate, incomplete, or cannot be verified against original records.`
        );
      }
      reasonLines.push(`- ${acctRef}: ${specifics.join(" ")}`);
      correctLines.push(
        customInstr
          ? `- ${acctRef}: ${customInstr}`
          : `- ${acctRef}: Conduct a reasonable reinvestigation under 15 U.S.C. §1681i and correct or delete any field on ${bLabel} that cannot be verified as accurate and complete.`
      );
    }
  }

  const evidenceList = buildEvidenceList(docs);
  const reportedBlock = reportedLines.join("\n");
  const reasonBlock = reasonLines.join("\n");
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
    PREVIOUS_RESULT: "Verified without addressing the specific factual discrepancies itemized below",
    NEW_EVIDENCE: evidenceList,
    REQUESTED_CORRECTION: correctBlock,
    REASON: reasonBlock,
    INSTRUCTION: correctBlock,
  };
}
