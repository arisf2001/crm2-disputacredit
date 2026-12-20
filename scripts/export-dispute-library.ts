import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PRO_DISPUTE_LIBRARY, LEGAL_PROVISIONS } from "../src/lib/pro-dispute-library";

const outPath = resolve(process.cwd(), "crm3/dispute_engine/library.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      source: "crm2-disputacredit/src/lib/pro-dispute-library.ts",
      legalProvisions: LEGAL_PROVISIONS,
      templates: PRO_DISPUTE_LIBRARY,
    },
    null,
    2
  )
);
console.log(`Exported ${PRO_DISPUTE_LIBRARY.length} templates to ${outPath}`);
