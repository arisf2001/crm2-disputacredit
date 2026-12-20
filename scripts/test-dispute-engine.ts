import assert from "node:assert/strict";
import { PRO_DISPUTE_LIBRARY } from "../src/lib/pro-dispute-library";
import {
  buildDisputePlan,
  targetEntitiesFor,
  type DisputeEngineClient,
  type DisputeEngineItem,
  type DisputeEngineTemplate,
} from "../src/lib/dispute-engine";
import { disputeProcessState } from "../src/lib/dispute-process";

const templates: DisputeEngineTemplate[] = PRO_DISPUTE_LIBRARY.map((t) => ({
  code: t.template_id,
  name: t.template_name,
  category: t.dispute_category,
  subcategory: t.dispute_subcategory,
  targetEntity: t.target_entity,
  round: t.dispute_round,
  bodyText: t.bodyText,
}));

const docs = [
  { type: "ID_FRONT", fileName: "lic.jpeg" },
  { type: "PROOF_OF_ADDRESS", fileName: "bill.jpg" },
  { type: "SSN_CARD", fileName: "ssn.jpeg" },
];

function item(overrides: Partial<DisputeEngineItem> = {}): DisputeEngineItem {
  return {
    id: "i1",
    reportId: "rep1",
    bureau: "EQUIFAX",
    creditorName: "JPMCB CARD",
    creditorAddress: "P.O. Box 15298, Wilmington, DE 19850",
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
    isDisputable: true,
    selected: true,
    ...overrides,
  };
}

function client(items: DisputeEngineItem[], overrides: Partial<DisputeEngineClient> = {}): DisputeEngineClient {
  return {
    id: "c1",
    fullName: "Patria Peralta",
    address: "221 E Court St",
    apartment: null,
    city: "Allentown",
    state: "PA",
    zip: "18109",
    ssnLast4: "8754",
    dob: "1981-11-01",
    currentRound: 1,
    documents: docs,
    items,
    responses: [],
    ...overrides,
  };
}

let passed = 0;
function runTest(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log("=== SUITE AUTOMATIZADA: MOTOR DE DISPUTA (CRM2) ===\n");

runTest("1. Ronda 1: charge-off va al buró con la plantilla correcta", () => {
  const plan = buildDisputePlan({ client: client([item()]), templates });
  assert.equal(plan.letters.length, 1);
  const letter = plan.letters[0];
  assert.equal(letter.targetEntity, "CRA");
  assert.equal(letter.bureau, "EQUIFAX");
  assert.equal(letter.templateCode, "PRO_C07_R1");
  assert.equal(letter.blocked, false);
  assert.deepEqual(letter.itemIds, ["i1"]);
  assert.ok(letter.bodyText.includes("Patria Peralta".toUpperCase()));
});

runTest("2. Ronda 2 verificada: buró + acreedor original (furnisher directo)", () => {
  const targets = targetEntitiesFor(item(), 2, {}, [
    { round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" },
  ]);
  assert.deepEqual(new Set(targets), new Set(["CRA", "FURNISHER"]));

  const plan = buildDisputePlan({
    client: client([item()], {
      currentRound: 2,
      responses: [
        { round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" },
      ],
    }),
    templates,
  });
  const cra = plan.letters.find((l) => l.targetEntity === "CRA");
  const furn = plan.letters.find((l) => l.targetEntity === "FURNISHER");
  assert.ok(cra);
  assert.equal(cra.templateCode, "PRO_R2_VERIFIED");
  assert.ok(furn);
  assert.equal(furn.templateCode, "PRO_FURN_DIRECT");
  assert.equal(furn.recipientType, "CREDITOR");
  assert.equal(furn.recipientName, "JPMCB CARD");
  assert.ok(furn.bodyText.includes("FCRA § 623(a)(8)"));
  assert.ok(furn.bodyText.includes("conduct an investigation of the following disputed fields"));
});

runTest("3. Colección de tercero: buró + debt collector (FDCPA)", () => {
  const collection = item({
    id: "col1",
    bureau: "EXPERIAN",
    creditorName: "MIDLAND CREDIT MANAGEMENT",
    creditorAddress: "P.O. Box 939069, San Diego, CA 92193",
    category: "COLLECTION",
    statusText: "Collection | Unpaid",
    balance: "$1,120",
    dateOpened: "05/01/2024",
    dla: "05/01/2024",
  });
  const targets = targetEntitiesFor(collection, 2, {}, []);
  assert.deepEqual(new Set(targets), new Set(["CRA", "DEBT_COLLECTOR"]));

  const plan = buildDisputePlan({ client: client([collection], { currentRound: 2 }), templates });
  const dc = plan.letters.find((l) => l.targetEntity === "DEBT_COLLECTOR");
  assert.ok(dc);
  assert.equal(dc.templateCode, "PRO_E07_DC");
  assert.equal(dc.recipientType, "CREDITOR");
  assert.ok(dc.bodyText.includes("FDCPA § 809(b)"));
  assert.ok(dc.bodyText.includes("provide verification of the following disputed fields"));
});

runTest("4. Ronda 3 sin resolver: buró + escalación regulatoria", () => {
  const plan = buildDisputePlan({
    client: client([item()], {
      currentRound: 3,
      responses: [
        { round: 2, bureau: "EQUIFAX", outcome: "NO_CHANGE", receivedAt: "2026-12-01" },
      ],
    }),
    templates,
  });
  const cra = plan.letters.find((l) => l.targetEntity === "CRA");
  const reg = plan.letters.find((l) => l.targetEntity === "REGULATOR");
  assert.ok(cra);
  assert.equal(cra.templateCode, "PRO_R3_UNRESOLVED");
  assert.ok(reg);
  assert.equal(reg.templateCode, "PRO_ESCALATION_CFPB");
  assert.equal(reg.recipientType, "REGULATOR");
  assert.ok(reg.recipientName.includes("Consumer Financial Protection Bureau"));
});

runTest("5. Cuenta positiva abierta al día: no se disputa", () => {
  const positive = item({
    id: "pos1",
    bureau: "EXPERIAN",
    creditorName: "MOHELA/DOFED",
    category: "COLLECTION",
    statusText: "Open | Payment Status: Current | Late: 30d:0 60d:0 90d:0",
    balance: "$21,126",
    pastDue: "$0",
    dateOpened: "04/01/2023",
    dla: "10/31/2026",
    lastPaymentDate: "07/20/2024",
  });
  const plan = buildDisputePlan({ client: client([positive]), templates });
  assert.equal(plan.letters.length, 0);
  assert.equal(plan.stats.skipped, 1);
  assert.ok(plan.skipped[0].reason.toLowerCase().includes("positiva"));
});

runTest("6. Agrupación por buró y plantilla: una carta con dos partidas", () => {
  const a = item({ id: "a1" });
  const b = item({
    id: "b1",
    creditorName: "CHASE BANK",
    accountNumber: "****1111",
    statusText: "Closed (02/02/2024) | Payment Status: Chargeoff",
  });
  const plan = buildDisputePlan({ client: client([a, b]), templates });
  const craLetters = plan.letters.filter((l) => l.targetEntity === "CRA");
  assert.equal(craLetters.length, 1);
  assert.equal(craLetters[0].itemIds.length, 2);
});

runTest("7. Agrupación BY_ACCOUNT: una carta por cuenta", () => {
  const a = item({ id: "a1" });
  const b = item({ id: "b1", creditorName: "CHASE BANK", accountNumber: "****1111" });
  const plan = buildDisputePlan({
    client: client([a, b]),
    templates,
    options: { groupingMode: "BY_ACCOUNT" },
  });
  assert.equal(plan.letters.filter((l) => l.targetEntity === "CRA").length, 2);
});

runTest("8. Expediente incompleto: reporta documentos faltantes", () => {
  const plan = buildDisputePlan({
    client: client([item()], { documents: [] }),
    templates,
  });
  assert.ok(plan.missingInfo.some((m) => /identificación|dirección/i.test(m)));
});

runTest("9. Partidas no seleccionadas o no disputables se excluyen", () => {
  const plan = buildDisputePlan({
    client: client([
      item({ id: "a1", selected: false }),
      item({ id: "b1", isDisputable: false }),
    ]),
    templates,
  });
  assert.equal(plan.letters.length, 0);
  assert.equal(plan.stats.disputableItems, 0);
});

runTest("10. La ronda 3 incluye regulador sólo si hay respuesta previa no eliminada", () => {
  const noResponses = targetEntitiesFor(item(), 3, {}, []);
  assert.ok(!noResponses.includes("REGULATOR"));

  const deleted = targetEntitiesFor(item(), 3, {}, [
    { round: 2, bureau: "EQUIFAX", outcome: "DELETED", receivedAt: "2026-12-01" },
  ]);
  assert.ok(!deleted.includes("REGULATOR"));
});

runTest("11. La ronda 4 conserva la carta al buró como línea base", () => {
  const plan = buildDisputePlan({
    client: client([item()], {
      currentRound: 4,
      responses: [
        { round: 3, bureau: "EQUIFAX", outcome: "NO_CHANGE", receivedAt: "2026-12-01" },
      ],
    }),
    templates,
  });
  assert.ok(plan.letters.some((l) => l.targetEntity === "CRA"));
  assert.ok(plan.letters.some((l) => l.targetEntity === "REGULATOR"));
});

runTest("12. Un solo buró: la evidencia no se declara como Three-Bureau", () => {
  const plan = buildDisputePlan({ client: client([item()]), templates });
  assert.ok(plan.letters[0].bodyText.includes("Consumer Credit Report excerpts"));
  assert.ok(!plan.letters[0].bodyText.includes("Three-Bureau"));
});

runTest("13. Tres burós: la evidencia se identifica como Three-Bureau", () => {
  const plan = buildDisputePlan({
    client: client([
      item({ id: "i1", bureau: "EQUIFAX" }),
      item({ id: "i2", bureau: "EXPERIAN", creditorName: "OTHER BANK" }),
      item({ id: "i3", bureau: "TRANSUNION", creditorName: "THIRD BANK" }),
    ]),
    templates,
  });
  assert.ok(plan.letters.length > 0);
  assert.ok(plan.letters[0].bodyText.includes("Three-Bureau Consumer Credit Report excerpts"));
});

runTest("14. Una plantilla de otro destinatario no se envía por error", () => {
  const limited = templates.filter((t) => t.code === "PRO_R3_UNRESOLVED");
  const plan = buildDisputePlan({
    client: client([item()], {
      currentRound: 2,
      responses: [
        { round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" },
      ],
    }),
    templates: limited,
  });
  assert.ok(!plan.letters.some((l) => l.targetEntity === "FURNISHER"));
  assert.ok(plan.warnings.some((w) => w.includes("no corresponde al destinatario")));
});

runTest("15. Una partida sin buró válido se omite", () => {
  const plan = buildDisputePlan({
    client: client([item({ bureau: "UNKNOWN" })]),
    templates,
  });
  assert.equal(plan.letters.length, 0);
  assert.equal(plan.skipped.length, 1);
  assert.ok(plan.skipped[0].reason.includes("buró válido"));
});

runTest("16. Una carta directa sin dirección queda bloqueada", () => {
  const plan = buildDisputePlan({
    client: client([item({ creditorAddress: null })], {
      currentRound: 2,
      responses: [
        { round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" },
      ],
    }),
    templates,
  });
  const furnisher = plan.letters.find((l) => l.targetEntity === "FURNISHER");
  assert.ok(furnisher);
  assert.equal(furnisher.blocked, true);
  assert.ok(
    furnisher.quality.violations.some((v) => v.rule === "MISSING_RECIPIENT_ADDRESS")
  );
});

runTest("17. Cartas directas no mezclan burós distintos", () => {
  const plan = buildDisputePlan({
    client: client(
      [
        item({ id: "i1", bureau: "EQUIFAX" }),
        item({ id: "i2", bureau: "EXPERIAN", accountNumber: "****2222" }),
      ],
      {
        currentRound: 2,
        responses: [
          { round: 1, bureau: "EQUIFAX", outcome: "VERIFIED", receivedAt: "2026-12-01" },
        ],
      }
    ),
    templates,
  });
  const furnishers = plan.letters.filter((l) => l.targetEntity === "FURNISHER");
  assert.equal(furnishers.length, 2);
  assert.deepEqual(
    new Set(furnishers.map((l) => l.bureau)),
    new Set(["EQUIFAX", "EXPERIAN"])
  );
  assert.ok(furnishers.every((l) => l.itemIds.length === 1));
});

runTest("18. Reclamos al regulador se separan por buró", () => {
  const plan = buildDisputePlan({
    client: client(
      [
        item({ id: "i1", bureau: "EQUIFAX" }),
        item({ id: "i2", bureau: "EXPERIAN", accountNumber: "****2222" }),
      ],
      {
        currentRound: 3,
        responses: [
          { round: 2, bureau: "EQUIFAX", outcome: "NO_CHANGE", receivedAt: "2026-12-01" },
        ],
      }
    ),
    templates,
  });
  const regulators = plan.letters.filter((l) => l.targetEntity === "REGULATOR");
  assert.equal(regulators.length, 2);
  assert.deepEqual(
    regulators.flatMap((l) => l.itemIds).sort(),
    ["i1", "i2"]
  );
  assert.ok(regulators.every((l) => l.itemIds.length === 1));
});

runTest("19. Sin reporte, el área de disputa pide agregarlo", () => {
  const state = disputeProcessState({ reports: [], items: [] });
  assert.equal(state.stage, "ADD_REPORT");
  assert.equal(state.nextAction, "add_report");
  assert.equal(state.hasReport, false);
});

runTest("20. Reporte cargado sin analizar pide el análisis", () => {
  const state = disputeProcessState({
    reports: [{ id: "r1", status: "LOADED" }],
    items: [],
  });
  assert.equal(state.stage, "ANALYZE_REPORT");
  assert.equal(state.nextAction, "analyze_report");
  assert.equal(state.reportId, "r1");
});

runTest("21. Análisis en curso no dispara otro análisis", () => {
  const state = disputeProcessState({
    reports: [{ id: "r1", status: "ANALYZING" }],
  });
  assert.equal(state.stage, "ANALYZING");
  assert.equal(state.nextAction, "wait");
  assert.equal(state.analyzing, true);
});

runTest("22. Reporte analizado sin partidas disputables", () => {
  const state = disputeProcessState({
    reports: [{ id: "r1", status: "ANALYZED" }],
    items: [{ isDisputable: false }, { isDisputable: true, selected: false }],
  });
  assert.equal(state.stage, "NO_DISPUTABLE_ITEMS");
  assert.equal(state.nextAction, "review_items");
  assert.equal(state.disputableItems, 0);
});

runTest("23. Reporte analizado con partidas listas para cartas", () => {
  const state = disputeProcessState({
    reports: [{ id: "r1", status: "ANALYZED" }],
    items: [{}, { selected: false }],
  });
  assert.equal(state.stage, "READY_FOR_LETTERS");
  assert.equal(state.nextAction, "generate_letters");
  assert.equal(state.disputableItems, 1);
});

console.log(`\n✅ TODAS LAS PRUEBAS PASARON: ${passed}/${passed}\n`);
