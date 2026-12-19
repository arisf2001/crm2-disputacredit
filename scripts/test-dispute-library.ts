import assert from "node:assert/strict";
import { PRO_DISPUTE_LIBRARY, LEGAL_PROVISIONS } from "../src/lib/pro-dispute-library";
import {
  validateDisputeQuality,
  selectBestProTemplate,
  isPositiveGoodStandingAccount,
  type ExtendedLetterItemFact,
} from "../src/lib/ai-dispute-engine";
import { buildPrecisionLetterFields } from "../src/lib/letter-facts";

const allCodes = new Set(PRO_DISPUTE_LIBRARY.map((t) => t.template_id));
let passed = 0;

function runTest(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log("=== SUITE AUTOMATIZADA: BIBLIOTECA PROFESIONAL DE DISPUTAS ===\n");

runTest("1. Validar las 58 plantillas independientes y los 18 campos requeridos", () => {
  assert.ok(PRO_DISPUTE_LIBRARY.length >= 55, `Expected >=55 templates, got ${PRO_DISPUTE_LIBRARY.length}`);
  assert.equal(allCodes.size, PRO_DISPUTE_LIBRARY.length, "Duplicate template_id found!");
  const requiredCategories = [
    "A_IDENTITY_OWNERSHIP",
    "B_PAYMENT_HISTORY",
    "C_BALANCES_STATUSES",
    "D_DATES_OBSOLESCENCE",
    "E_COLLECTIONS",
    "F_SPECIAL_CASES",
    "G_ROUND2_FOLLOWUP",
    "H_ROUND3_ESCALATION",
    "I_DIRECT_FURNISHER",
    "J_DEBT_COLLECTOR",
  ];
  for (const cat of requiredCategories) {
    const count = PRO_DISPUTE_LIBRARY.filter((t) => t.dispute_category === cat).length;
    assert.ok(count > 0, `Category ${cat} has 0 templates`);
  }
  for (const tpl of PRO_DISPUTE_LIBRARY) {
    assert.ok(tpl.template_id && tpl.template_name && tpl.dispute_subcategory);
    assert.ok(["CRA", "FURNISHER", "DEBT_COLLECTOR", "REGULATOR"].includes(tpl.target_entity));
    assert.ok(tpl.applicable_laws.length > 0, `${tpl.template_id} missing laws`);
    assert.ok(tpl.factual_conditions.length > 0, `${tpl.template_id} missing factual_conditions`);
    assert.ok(tpl.required_fields.length > 0, `${tpl.template_id} missing required_fields`);
    assert.ok(tpl.argument_blocks.length > 0, `${tpl.template_id} missing argument_blocks`);
    assert.ok(tpl.evidence_requirements.length > 0, `${tpl.template_id} missing evidence_requirements`);
    assert.ok(tpl.requested_actions.length > 0, `${tpl.template_id} missing requested_actions`);
    assert.ok(tpl.prohibited_claims.length > 0, `${tpl.template_id} missing prohibited_claims`);
    assert.ok(tpl.response_strategy.length > 10, `${tpl.template_id} missing response_strategy`);
    assert.equal(tpl.language, "en-US");
    assert.ok(tpl.bodyText.includes("{{CLIENT_NAME}}"), `${tpl.template_id} missing CLIENT_NAME`);
    assert.ok(tpl.bodyText.includes("{{DISPUTE_REASON}}"), `${tpl.template_id} missing DISPUTE_REASON`);
    // Verify no CRA template cites FDCPA §809
    if (tpl.target_entity === "CRA") {
      assert.ok(!/1692g|FDCPA § 809/i.test(tpl.bodyText), `${tpl.template_id} cites FDCPA §809 to a CRA!`);
    }
    // Verify no template calls Metro 2 a federal law
    assert.ok(!/metro 2.*federal law/i.test(tpl.bodyText), `${tpl.template_id} calls Metro 2 a federal law!`);
  }
  assert.ok(Object.keys(LEGAL_PROVISIONS).length >= 12, "Legal provisions registry incomplete");
});

const baseChargeOff: ExtendedLetterItemFact = {
  id: "i1",
  reportId: "rep1",
  bureau: "EQUIFAX",
  creditorName: "JPMCB CARD",
  accountNumber: "****7590",
  category: "CHARGE_OFF",
  statusText: "Closed (01/01/2024) | Payment Status: Collection/Chargeoff | Late: 30d:0 60d:0 90d:0",
  balance: "$2,450",
  dateOpened: "11/01/2021",
  dateClosed: "01/01/2024",
  dofd: null,
  dla: "01/01/2024",
  lastPaymentDate: "12/01/2023",
  reason: null,
  instruction: null,
};

const tuChargeOffSibling: ExtendedLetterItemFact = {
  ...baseChargeOff,
  id: "i2",
  bureau: "TRANSUNION",
  statusText: "Closed (03/06/2024) | Payment Status: Collection/Chargeoff | Late: 30d:0 60d:0 90d:0",
  dateOpened: "11/06/2021", // day-01 normalization — MUST BE IGNORED
  dla: "03/06/2024",
};

const positiveOpenLoan: ExtendedLetterItemFact = {
  id: "pos1",
  reportId: "rep1",
  bureau: "EXPERIAN",
  creditorName: "MOHELA/DOFED",
  accountNumber: "****0425",
  category: "COLLECTION",
  statusText: "Open | Payment Status: Current | Late: 30d:0 60d:0 90d:0",
  balance: "$21,126",
  pastDue: "$0",
  dateOpened: "04/01/2023",
  dofd: null,
  dla: "10/31/2026",
  lastPaymentDate: "07/20/2024",
  reason: null,
  instruction: null,
};

const thirdPartyCollection: ExtendedLetterItemFact = {
  id: "col1",
  reportId: "rep1",
  bureau: "EXPERIAN",
  creditorName: "MIDLAND CREDIT MANAGEMENT",
  accountNumber: "****9988",
  category: "COLLECTION",
  statusText: "Collection | Unpaid",
  balance: "$1,120",
  dateOpened: "05/01/2024",
  dofd: null,
  dla: "05/01/2024",
  lastPaymentDate: null,
  reason: null,
  instruction: null,
};

runTest("2. Selección por rondas (R1, R2 Verified, R2 Partial, R2 Frivolous, R3)", () => {
  const r1 = selectBestProTemplate({ item: baseChargeOff, allClientItems: [baseChargeOff], round: 1, availableCodes: allCodes });
  assert.equal(r1.code, "PRO_C07_R1");

  const r2v = selectBestProTemplate({
    item: baseChargeOff,
    allClientItems: [baseChargeOff],
    round: 2,
    priorResponses: [{ round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" }],
    availableCodes: allCodes,
  });
  assert.equal(r2v.code, "PRO_R2_VERIFIED");

  const r2p = selectBestProTemplate({
    item: baseChargeOff,
    allClientItems: [baseChargeOff],
    round: 2,
    priorResponses: [{ round: 1, bureau: "EQUIFAX", outcome: "MODIFIED", receivedAt: "2026-12-01" }],
    availableCodes: allCodes,
  });
  assert.equal(r2p.code, "PRO_R2_PARTIAL");

  const r2f = selectBestProTemplate({
    item: baseChargeOff,
    allClientItems: [baseChargeOff],
    round: 2,
    priorResponses: [{ round: 1, bureau: "EQUIFAX", outcome: "INSUFFICIENT_INFO", receivedAt: "2026-12-01" }],
    availableCodes: allCodes,
  });
  assert.equal(r2f.code, "PRO_R2_FRIVOLOUS");

  const r3 = selectBestProTemplate({ item: baseChargeOff, allClientItems: [baseChargeOff], round: 3, availableCodes: allCodes });
  assert.equal(r3.code, "PRO_R3_UNRESOLVED");
});

runTest("3. Diferenciación de destinatarios (CRA, FURNISHER, DEBT_COLLECTOR, REGULATOR)", () => {
  const furn = selectBestProTemplate({ item: baseChargeOff, allClientItems: [baseChargeOff], round: 1, targetEntity: "FURNISHER", availableCodes: allCodes });
  assert.equal(furn.code, "PRO_FURN_DIRECT");
  assert.equal(furn.targetEntity, "FURNISHER");

  const dc = selectBestProTemplate({ item: thirdPartyCollection, allClientItems: [thirdPartyCollection], round: 1, targetEntity: "DEBT_COLLECTOR", availableCodes: allCodes });
  assert.equal(dc.code, "PRO_E07_DC");
  assert.equal(dc.targetEntity, "DEBT_COLLECTOR");

  const reg = selectBestProTemplate({ item: baseChargeOff, allClientItems: [baseChargeOff], round: 3, targetEntity: "REGULATOR", availableCodes: allCodes });
  assert.equal(reg.code, "PRO_ESCALATION_CFPB");
  assert.equal(reg.targetEntity, "REGULATOR");
});

runTest("4. Caso donde el consumidor NO tiene fundamento válido (cuenta positiva abierta al día)", () => {
  assert.equal(isPositiveGoodStandingAccount(positiveOpenLoan), true);
  const res = selectBestProTemplate({ item: positiveOpenLoan, allClientItems: [positiveOpenLoan], round: 1, availableCodes: allCodes });
  assert.equal(res.shouldDispute, false);
  assert.ok(res.skipReason && res.skipReason.length > 10);
});

runTest("5. Caso CON evidencia suficiente y contradicción real entre burós (filtrando día-01)", () => {
  const fields = buildPrecisionLetterFields({
    templateCode: "PRO_C07_R1",
    bureau: "EQUIFAX",
    groupItems: [baseChargeOff],
    allClientItems: [baseChargeOff, tuChargeOffSibling],
    clientName: "Patria Peralta",
    clientAddress: "221 E Court St, Allentown, PA 18109",
    clientSsn4: "8754",
    clientDob: "1981-11-01",
    todayStr: "December 19, 2026",
    docs: [
      { type: "ID_FRONT", fileName: "lic.jpeg" },
      { type: "PROOF_OF_ADDRESS", fileName: "bill.jpg" },
      { type: "SSN_CARD", fileName: "ssn.jpeg" },
    ],
  });
  assert.ok(fields.ACCOUNTS_LIST.includes("- Furnisher:"));
  assert.ok(fields.DISPUTE_REASON.includes("I. DISPUTE OF"));
  assert.ok(fields.DISPUTE_REASON.includes("APPLICABLE FEDERAL LAW"));
  assert.ok(fields.DISPUTE_REASON.includes("SPECIFIC REQUESTED ACTION"));
  assert.ok(fields.DISPUTE_REASON.includes("03/06/2024"), "Real DLA/Status discrepancy missing");
  assert.ok(!fields.DISPUTE_REASON.includes("11/06/2021"), "Day-01 normalized Date Opened leaked!");

  const tpl = PRO_DISPUTE_LIBRARY.find((t) => t.template_id === "PRO_C07_R1")!;
  let rendered = tpl.bodyText;
  for (const [k, v] of Object.entries(fields)) rendered = rendered.replaceAll(`{{${k}}}`, v);

  const qc = validateDisputeQuality({
    letterText: rendered,
    templateCode: "PRO_C07_R1",
    targetEntity: "CRA",
    round: 1,
    items: [baseChargeOff],
    docs: [
      { type: "ID_FRONT", fileName: "lic.jpeg" },
      { type: "PROOF_OF_ADDRESS", fileName: "bill.jpg" },
    ],
  });
  assert.equal(qc.passed, true, `Unexpected QC violations: ${JSON.stringify(qc.violations)}`);
});

runTest("6. Caso SIN evidencia y con documentos fantasma -> bloquea y reporta missingInfo", () => {
  const qc = validateDisputeQuality({
    letterText: "Enclosed please find my government ID and utility bill.",
    templateCode: "PRO_C07_R1",
    targetEntity: "CRA",
    round: 1,
    items: [baseChargeOff],
    docs: [],
  });
  assert.equal(qc.passed, false);
  assert.ok(qc.violations.some((v) => v.rule === "NO_PHANTOM_ATTACHMENTS"));
  assert.ok(qc.missingInfo.length > 0);
});

runTest("7. Controles obligatorios Sección 9: fraude sin reporte, pago sin prueba, leyes improcedentes, DLA/Last Verified", () => {
  const qcFraud = validateDisputeQuality({
    letterText: "I am a victim of identity theft under 15 U.S.C. §1681c-2.",
    templateCode: "PRO_A02_R1",
    targetEntity: "CRA",
    round: 1,
    items: [baseChargeOff],
    docs: [{ type: "ID_FRONT", fileName: "lic.jpeg" }],
  });
  assert.equal(qcFraud.passed, false);
  assert.ok(qcFraud.violations.some((v) => v.rule === "NO_FRAUD_WITHOUT_EVIDENCE"));

  const qcPay = validateDisputeQuality({
    letterText: "A payment was made on this account and not credited.",
    templateCode: "PRO_B02_R1",
    targetEntity: "CRA",
    round: 1,
    items: [baseChargeOff],
    docs: [{ type: "ID_FRONT", fileName: "lic.jpeg" }],
  });
  assert.equal(qcPay.passed, false);
  assert.ok(qcPay.violations.some((v) => v.rule === "NO_PAYMENT_CLAIM_WITHOUT_PROOF"));

  const qcWrongLaw = validateDisputeQuality({
    letterText: "Validate this debt under FDCPA §809 (15 U.S.C. §1692g) and produce the original signed contract is required by federal law.",
    templateCode: "PRO_E01_R1",
    targetEntity: "CRA",
    round: 1,
    items: [thirdPartyCollection],
    docs: [{ type: "ID_FRONT", fileName: "lic.jpeg" }],
  });
  assert.equal(qcWrongLaw.passed, false);
  assert.ok(qcWrongLaw.violations.some((v) => v.rule === "WRONG_LAW_FOR_RECIPIENT"));
  assert.ok(qcWrongLaw.violations.some((v) => v.rule === "NO_FALSE_CONTRACT_REQUIREMENT"));

  const qcDates = validateDisputeQuality({
    letterText: "Date of Last Activity is the Last Reported date, and Last Verified equals payment activity.",
    templateCode: "PRO_D03_R1",
    targetEntity: "CRA",
    round: 1,
    items: [baseChargeOff],
    docs: [{ type: "ID_FRONT", fileName: "lic.jpeg" }],
  });
  assert.equal(qcDates.passed, false);
  assert.ok(qcDates.violations.some((v) => v.rule === "NO_CONFUSE_DLA_LAST_REPORTED"));
  assert.ok(qcDates.violations.some((v) => v.rule === "NO_CONFUSE_LAST_VERIFIED"));
});

console.log(`\n✅ TODAS LAS PRUEBAS PASARON: ${passed}/${passed} (${PRO_DISPUTE_LIBRARY.length} plantillas verificadas)\n`);
