import { BUREAU_INFO } from "./format";
import { buildPrecisionLetterFields, type LetterDocInfo } from "./letter-facts";
import {
  isOriginalCreditorBank,
  selectBestProTemplate,
  validateDisputeQuality,
  type DisputeQualityReport,
  type ExtendedLetterItemFact,
  type PriorResponseSummary,
  type QualityViolation,
} from "./ai-dispute-engine";
import type { TargetEntity } from "./pro-dispute-library";

export interface DisputeEngineItem extends ExtendedLetterItemFact {
  id: string;
  reportId?: string | null;
  clientId?: string | null;
  creditorAddress?: string | null;
  selected?: boolean;
  isDisputable?: boolean;
  approvalStatus?: string | null;
  targetEntity?: string | null;
  templateType?: string | null;
  round?: number;
}

export interface DisputeEngineDoc extends LetterDocInfo {
  id?: string;
  mimeType?: string | null;
  filePath?: string | null;
}

export interface DisputeEngineTemplate {
  code: string;
  name: string;
  category: string;
  subcategory?: string | null;
  targetEntity?: string | null;
  round: number;
  bodyText: string;
}

export interface DisputeEngineClient {
  id: string;
  fullName: string;
  address?: string | null;
  apartment?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  ssnLast4?: string | null;
  dob?: string | null;
  currentRound?: number | null;
  lastRoundFinishedAt?: Date | string | null;
  documents: DisputeEngineDoc[];
  items: DisputeEngineItem[];
  responses?: PriorResponseSummary[];
}

export interface DisputeEngineOptions {
  groupingMode?: string;
  attachedDocTypes?: string[] | null;
  includeFurnisher?: boolean;
  includeDebtCollector?: boolean;
  includeRegulator?: boolean;
  force?: boolean;
  today?: Date;
}

export interface DisputeEngineLetter {
  key: string;
  title: string;
  recipientType: "BUREAU" | "CREDITOR" | "REGULATOR";
  recipientName: string;
  recipientAddress: string;
  bureau: string | null;
  templateCode: string;
  targetEntity: TargetEntity;
  round: number;
  itemIds: string[];
  bodyText: string;
  quality: DisputeQualityReport;
  blocked: boolean;
  blockReasons: string[];
}

export interface DisputeEngineSkip {
  itemId: string;
  creditorName: string;
  bureau: string;
  targetEntity: TargetEntity;
  reason: string;
}

export interface DisputePlan {
  clientId: string;
  round: number;
  letters: DisputeEngineLetter[];
  skipped: DisputeEngineSkip[];
  stats: {
    totalItems: number;
    disputableItems: number;
    letters: number;
    blocked: number;
    skipped: number;
  };
  missingInfo: string[];
  violations: QualityViolation[];
  nextRoundDueAt: string;
  generatedAt: string;
  warnings: string[];
}

const REGULATOR_RECIPIENT = {
  name: "Consumer Financial Protection Bureau",
  address: "1700 G Street NW\nWashington, DC 20552",
};

function formatClientAddress(c: DisputeEngineClient): string {
  const line1 = [c.address, c.apartment].filter(Boolean).join(" ");
  const line2 = [c.city, [c.state, c.zip].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [line1, line2].filter(Boolean).join("\n") || "Address on file";
}

function normalizeCreditor(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isCollection(item: DisputeEngineItem): boolean {
  return item.category === "COLLECTION" || /collection/i.test(item.statusText || "");
}

function isDirectRecipientCandidate(item: DisputeEngineItem): boolean {
  return !["HARD_INQUIRY", "PERSONAL_INFO"].includes(item.category);
}

function isExplicitTarget(value: string | null | undefined): value is TargetEntity {
  return value === "FURNISHER" || value === "DEBT_COLLECTOR" || value === "REGULATOR";
}

/**
 * Chooses every recipient that has an independent legal duty to investigate the
 * same factual defect. CRA reinvestigation is always the baseline; direct
 * furnisher/collector letters are added when the account relationship or the
 * current round makes them appropriate.
 */
export function targetEntitiesFor(
  item: DisputeEngineItem,
  round: number,
  opts: DisputeEngineOptions,
  priorResponses: PriorResponseSummary[] = []
): TargetEntity[] {
  const targets = new Set<TargetEntity>();
  const explicit = isExplicitTarget(item.targetEntity) ? item.targetEntity : null;

  targets.add("CRA");
  if (explicit) targets.add(explicit);

  if (!isDirectRecipientCandidate(item)) {
    return Array.from(targets);
  }

  const isBank = isOriginalCreditorBank(item.creditorName);
  const collection = isCollection(item);
  const includeFurnisher = opts.includeFurnisher ?? round >= 2;
  const includeDebtCollector = opts.includeDebtCollector ?? round >= 2;

  if (includeFurnisher && isBank) {
    targets.add("FURNISHER");
  }
  if (includeDebtCollector && collection && !isBank) {
    targets.add("DEBT_COLLECTOR");
  }

  const unresolved = priorResponses.some((r) => r.outcome !== "DELETED");
  if ((opts.includeRegulator ?? true) && round >= 3 && unresolved) {
    targets.add("REGULATOR");
  }

  return Array.from(targets);
}

function recipientFor(
  target: TargetEntity,
  item: DisputeEngineItem,
  client: DisputeEngineClient
): {
  recipientType: DisputeEngineLetter["recipientType"];
  name: string;
  address: string;
  bureau: string | null;
} {
  if (target === "CRA") {
    const info = BUREAU_INFO[item.bureau];
    return {
      recipientType: "BUREAU",
      name: info?.name || item.bureau,
      address: info?.address || "Address on file",
      bureau: item.bureau,
    };
  }
  if (target === "REGULATOR") {
    return {
      recipientType: "REGULATOR",
      name: REGULATOR_RECIPIENT.name,
      address: REGULATOR_RECIPIENT.address,
      bureau: null,
    };
  }
  return {
    recipientType: "CREDITOR",
    name: item.creditorName,
    address: item.creditorAddress || "Address on file",
    bureau: item.bureau,
  };
}

function groupKeyFor(
  target: TargetEntity,
  item: DisputeEngineItem,
  templateCode: string,
  groupingMode: string
): string {
  if (target === "CRA") {
    if (groupingMode === "BY_ACCOUNT") return `CRA::${item.bureau}::${item.id}`;
    return `CRA::${item.bureau}::${templateCode}`;
  }
  if (target === "REGULATOR") return `REGULATOR::CFPB::${item.bureau}::${templateCode}`;
  return `${target}::${normalizeCreditor(item.creditorName)}::${item.bureau}::${templateCode}`;
}

function letterTitle(
  target: TargetEntity,
  templateCode: string,
  round: number,
  item: DisputeEngineItem,
  client: DisputeEngineClient,
  templateName = ""
): string {
  const label = (templateName || templateCode).replace(/\s*\(R\d+\s+[A-Z_]+\)\s*$/, "").trim();
  if (target === "CRA") {
    const bureau =
      item.bureau === "EQUIFAX"
        ? "Equifax"
        : item.bureau === "EXPERIAN"
          ? "Experian"
          : "TransUnion";
    return `${label} — ${bureau} (Ronda ${round})`;
  }
  if (target === "REGULATOR") {
    return `${label} — Queja CFPB (Ronda ${round})`;
  }
  const safeCreditor = item.creditorName.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 42);
  return `${label} — ${safeCreditor} (Ronda ${round})`;
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out;
}

function applicableLawsFor(target: TargetEntity): string[] {
  if (target === "CRA") return ["FCRA § 611 (15 U.S.C. § 1681i)"];
  if (target === "DEBT_COLLECTOR") {
    return ["FDCPA § 809 (15 U.S.C. § 1692g)", "FCRA § 623 (15 U.S.C. § 1681s-2)"];
  }
  if (target === "FURNISHER") {
    return ["FCRA § 623(a)(8) (15 U.S.C. § 1681s-2(a)(8))", "Reg V 12 C.F.R. § 1022.43"];
  }
  return ["FCRA § 611 (15 U.S.C. § 1681i)", "FCRA § 623 (15 U.S.C. § 1681s-2)"];
}

/**
 * Builds a complete, deterministic dispute plan. The function is pure: it does
 * not touch the database, which keeps the engine testable and lets the API
 * preview a round before creating any letters.
 */
export function buildDisputePlan(input: {
  client: DisputeEngineClient;
  templates: DisputeEngineTemplate[];
  options?: DisputeEngineOptions;
}): DisputePlan {
  const { client, templates } = input;
  const opts = input.options || {};
  const today = opts.today || new Date();
  const round = client.currentRound || 1;
  const groupingMode = (opts.groupingMode || "AUTO").toUpperCase();
  const priorResponses = (client.responses || [])
    .filter((r) => r.round < round)
    .sort((a, b) => b.round - a.round);
  const availableCodes = new Set(templates.map((t) => t.code));
  const templateMap = new Map(templates.map((t) => [t.code, t]));
  const allDocs = client.documents || [];
  const docs = opts.attachedDocTypes
    ? allDocs.filter((d) => opts.attachedDocTypes!.includes(d.type))
    : allDocs;
  const todayStr = today.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York",
  });
  const clientAddress = formatClientAddress(client);
  const previousDisputeDate = client.lastRoundFinishedAt
    ? new Date(client.lastRoundFinishedAt).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  const disputableItems = client.items.filter(
    (item) => item.isDisputable !== false && item.selected !== false
  );

  const grouped = new Map<
    string,
    {
      target: TargetEntity;
      templateCode: string;
      items: DisputeEngineItem[];
    }
  >();
  const skipped: DisputeEngineSkip[] = [];

  for (const item of disputableItems) {
    if (!BUREAU_INFO[item.bureau]) {
      skipped.push({
        itemId: item.id,
        creditorName: item.creditorName,
        bureau: item.bureau,
        targetEntity: "CRA",
        reason: "La partida no tiene un buró válido (EQUIFAX/EXPERIAN/TRANSUNION).",
      });
      continue;
    }

    const targets = targetEntitiesFor(item, round, opts, priorResponses);
    if (targets.length === 0) {
      skipped.push({
        itemId: item.id,
        creditorName: item.creditorName,
        bureau: item.bureau,
        targetEntity: "CRA",
        reason: "No aplica un destinatario de disputa para esta partida en la ronda actual.",
      });
      continue;
    }

    for (const target of targets) {
      const selection = selectBestProTemplate({
        item,
        allClientItems: client.items,
        round,
        targetEntity: target,
        priorResponses,
        availableCodes,
      });

      if (!selection.shouldDispute || !selection.code) {
        skipped.push({
          itemId: item.id,
          creditorName: item.creditorName,
          bureau: item.bureau,
          targetEntity: target,
          reason: selection.skipReason || "Sin fundamento verificable para disputar.",
        });
        continue;
      }

      const key = groupKeyFor(target, item, selection.code, groupingMode);
      const existing = grouped.get(key);
      if (existing) {
        if (!existing.items.some((i) => i.id === item.id)) existing.items.push(item);
      } else {
        grouped.set(key, { target, templateCode: selection.code, items: [item] });
      }
    }
  }

  const letters: DisputeEngineLetter[] = [];
  const missingInfo = new Set<string>();
  const violations: QualityViolation[] = [];
  const warnings: string[] = [];

  for (const [key, group] of grouped.entries()) {
    const template = templateMap.get(group.templateCode);
    if (!template) {
      warnings.push(`Plantilla ${group.templateCode} no está activa; se omite el grupo ${key}.`);
      continue;
    }
    if (template.targetEntity !== group.target) {
      warnings.push(
        `Plantilla ${group.templateCode} no corresponde al destinatario ${group.target}; se omite el grupo ${key}.`
      );
      continue;
    }

    const primary = group.items[0];
    const recipient = recipientFor(group.target, primary, client);
    const fields = buildPrecisionLetterFields({
      templateCode: group.templateCode,
      bureau: recipient.bureau || primary.bureau,
      groupItems: group.items,
      allClientItems: client.items,
      clientName: client.fullName,
      clientAddress,
      clientSsn4: client.ssnLast4 || "XXXX",
      clientDob: client.dob || "On file",
      todayStr,
      docs,
      previousDisputeDate,
      targetEntity: group.target,
    });

    if (group.target !== "CRA") {
      const bureauLabel =
        primary.bureau === "EQUIFAX"
          ? "Equifax"
          : primary.bureau === "EXPERIAN"
            ? "Experian"
            : "TransUnion";
      for (const field of [
        "ACCOUNTS_LIST",
        "DISPUTE_REASON",
        "REASON",
        "INSTRUCTION",
        "REPORTED_INFORMATION",
        "CORRECT_INFORMATION",
        "REQUESTED_CORRECTION",
      ]) {
        let value = fields[field];
        if (group.target === "REGULATOR") {
          value = value
            .split(`${bureauLabel} reports`)
            .join("The furnisher reports")
            .split(`${bureauLabel}'s reporting`)
            .join("the furnisher's reporting")
            .split(`${bureauLabel} consumer file`)
            .join("the consumer file");
        } else {
          value = value
            .split(`${bureauLabel} reports`)
            .join("Your institution reports")
            .split(`${bureauLabel}'s reporting`)
            .join("your institution's reporting")
            .split(`${bureauLabel} consumer file`)
            .join("your institution's records");
        }
        fields[field] = value
          .split(bureauLabel)
          .join(recipient.name)
          .split(`${recipient.name} Reported Status`)
          .join("Reported Status")
          .split(`${bureauLabel} Reported Status`)
          .join("Reported Status");
      }
      fields.RECIPIENT_NAME = recipient.name.toUpperCase();
      fields.RECIPIENT_ADDRESS = recipient.address.toUpperCase();
      fields.BUREAU_NAME = recipient.name.toUpperCase();
      fields.BUREAU_ADDRESS = recipient.address.toUpperCase();

      if (group.target === "FURNISHER") {
        for (const field of [
          "DISPUTE_REASON",
          "REASON",
          "INSTRUCTION",
          "CORRECT_INFORMATION",
          "REQUESTED_CORRECTION",
        ]) {
          fields[field] = fields[field]
            .split(
              `I request that ${recipient.name} conduct a reasonable reinvestigation of the following disputed fields:`
            )
            .join(
              `I request that ${recipient.name} conduct an investigation of the following disputed fields:`
            )
            .split(
              "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension."
            )
            .join(
              "Please complete the investigation within the period prescribed by FCRA § 623(a)(8) and 12 C.F.R. § 1022.43, generally 30 days from receipt of this dispute, subject to any legally permitted extension."
            )
            .split("Please provide the written investigation results and an updated copy of my consumer report.")
            .join(
              "Please provide the written investigation results and notify the consumer reporting agencies of any correction."
            )
            .split(
              "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information."
            )
            .join(
              "If you determine that any disputed information is accurate, please identify the specific records you relied on."
            );
        }
      }

      if (group.target === "DEBT_COLLECTOR") {
        for (const field of [
          "DISPUTE_REASON",
          "REASON",
          "INSTRUCTION",
          "CORRECT_INFORMATION",
          "REQUESTED_CORRECTION",
        ]) {
          fields[field] = fields[field]
            .split(
              `I request that ${recipient.name} conduct a reasonable reinvestigation of the following disputed fields:`
            )
            .join(`I request that ${recipient.name} provide verification of the following disputed fields:`)
            .split(
              "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension."
            )
            .join(
              "Please provide the verification required by FDCPA § 809(b), 15 U.S.C. § 1692g(b), within 30 days of receipt of this dispute. Until verification is provided, please cease collection of the disputed amount."
            )
            .split("Please provide the written investigation results and an updated copy of my consumer report.")
            .join(
              "Please provide the verification response in writing, including the name and address of the original creditor and an itemization of the amount claimed."
            )
            .split(
              "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information."
            )
            .join("If you cannot verify the disputed information, please delete the tradeline from my credit files.");
        }
      }

      if (group.target === "REGULATOR") {
        for (const field of [
          "DISPUTE_REASON",
          "REASON",
          "INSTRUCTION",
          "CORRECT_INFORMATION",
          "REQUESTED_CORRECTION",
        ]) {
          fields[field] = fields[field]
            .split(
              `I request that ${recipient.name} conduct a reasonable reinvestigation of the following disputed fields:`
            )
            .join(
              "I request that the Consumer Financial Protection Bureau review this complaint and direct the responsible furnisher and consumer reporting agency to correct the following disputed fields:"
            )
            .split(
              "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension."
            )
            .join(
              "Please review this complaint and coordinate with the responsible furnisher and consumer reporting agency to correct the inaccurate reporting."
            )
            .split("Please provide the written investigation results and an updated copy of my consumer report.")
            .join("Please provide the complaint response and confirm the corrective action taken.")
            .split(
              "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please modify or delete the affected information as required by the FCRA."
            )
            .join(
              "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please direct the responsible furnisher or consumer reporting agency to modify or delete the affected information as required by the FCRA."
            )
            .split(
              "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information."
            )
            .join(
              "I reserve the right to request the procedure used to determine the accuracy and completeness of the disputed information."
            );
        }
      }
    }

    const bodyText = renderTemplate(template.bodyText, fields);
    const quality = validateDisputeQuality({
      letterText: bodyText,
      templateCode: group.templateCode,
      targetEntity: group.target,
      round,
      items: group.items,
      docs,
      priorResponses,
    });

    for (const info of quality.missingInfo) missingInfo.add(info);
    violations.push(...quality.violations);

    const blockReasons = quality.violations
      .filter((v) => v.severity === "BLOCKER")
      .map((v) => v.message);

    letters.push({
      key,
      title: letterTitle(
        group.target,
        group.templateCode,
        round,
        primary,
        client,
        template.name
      ),
      recipientType: recipient.recipientType,
      recipientName: recipient.name,
      recipientAddress: recipient.address,
      bureau: recipient.bureau,
      templateCode: group.templateCode,
      targetEntity: group.target,
      round,
      itemIds: group.items.map((i) => i.id),
      bodyText,
      quality: {
        modelUsed: "DETERMINISTIC_PRO_ENGINE",
        shouldDispute: true,
        selectedTemplateCode: group.templateCode,
        targetEntity: group.target,
        round,
        detectedIssues: group.items.map((i) => `${i.creditorName}: ${i.category}`),
        applicableLaws: applicableLawsFor(group.target),
        supportingFacts: group.items.map(
          (i) =>
            `${i.creditorName} (${i.accountNumber || "N/A"}) on ${i.bureau}: Status=${i.statusText || "N/A"}, DLA=${i.dla || "N/A"}`
        ),
        supportingDocuments: docs
          .filter((d) => d.type !== "SIGNATURE")
          .map((d) => `${d.type}: ${d.fileName}`),
        missingInfo: quality.missingInfo,
        violations: quality.violations,
        passed: quality.passed,
      },
      blocked: !quality.passed,
      blockReasons,
    });
  }

  letters.sort((a, b) => {
    const order: Record<TargetEntity, number> = {
      CRA: 0,
      FURNISHER: 1,
      DEBT_COLLECTOR: 2,
      REGULATOR: 3,
    };
    return order[a.targetEntity] - order[b.targetEntity] || a.title.localeCompare(b.title);
  });

  const nextRoundDue = new Date(today);
  nextRoundDue.setDate(nextRoundDue.getDate() + 30);

  return {
    clientId: client.id,
    round,
    letters,
    skipped,
    stats: {
      totalItems: client.items.length,
      disputableItems: disputableItems.length,
      letters: letters.length,
      blocked: letters.filter((l) => l.blocked).length,
      skipped: skipped.length,
    },
    missingInfo: Array.from(missingInfo),
    violations,
    nextRoundDueAt: nextRoundDue.toISOString(),
    generatedAt: today.toISOString(),
    warnings,
  };
}
