import { prisma } from "./prisma";
import { hashPassword } from "./auth";
import { MASTER_ENGLISH_TEMPLATES } from "./master-templates";
import { PRO_DISPUTE_LIBRARY } from "./pro-dispute-library";

const DEFAULT_TEMPLATES = [
  {
    code: "INQUIRIES_R1",
    name: "Inquiries R1",
    round: 1,
    category: "Hard Inquiry",
    fileName: "Inquiry R1.pdf",
    bodyText: `{{CLIENT_NAME}}
{{CLIENT_ADDRESS}}
SSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}

{{RECIPIENT_NAME}}
{{RECIPIENT_ADDRESS}}

{{DATE}}

RE: UNAUTHORIZED HARD INQUIRY DISPUTE — FCRA § 604 / 15 U.S.C. § 1681b

To Whom It May Concern:

Upon reviewing my credit report, I discovered the following unauthorized hard inquiry(ies) listed on my file. I did not authorize these inquiries and no permissible purpose exists under 15 U.S.C. § 1681b:

{{ACCOUNTS_LIST}}

Reason: {{REASON}}
Instruction: {{INSTRUCTION}}

Please verify permissible purpose with signed written authorization or delete these unauthorized inquiries from my credit file within 30 days as required by the Fair Credit Reporting Act (15 U.S.C. § 1681i), and send me an updated copy of my credit report.

Enclosed are copies of my photo identification, Social Security card, and proof of current address.

Sincerely,

{{CLIENT_NAME}}`,
  },
  {
    code: "LATEPAYMENT_R1",
    name: "Latepayment R1",
    round: 1,
    category: "Pago atrasado",
    fileName: "Late payment R1.pdf",
    bodyText: `{{CLIENT_NAME}}
{{CLIENT_ADDRESS}}
SSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}

{{RECIPIENT_NAME}}
{{RECIPIENT_ADDRESS}}

{{DATE}}

RE: FORMAL DISPUTE OF INACCURATE LATE PAYMENT REPORTING — FCRA § 611

To Whom It May Concern:

I am writing to formally dispute inaccurate late payment history currently being reported on my credit profile for the following account(s):

{{ACCOUNTS_LIST}}

Reason: {{REASON}}
Instruction: {{INSTRUCTION}}

Under 15 U.S.C. § 1681i and § 1681s-2, I demand a thorough reinvestigation of the payment history, dates, and status reported. If the furnisher cannot verify the exact dates and accuracy of every reported late mark with original records, please update the account(s) to "Paid as Agreed / Never Late" or remove the inaccurate derogatory entries immediately.

Enclosed are copies of my photo identification, Social Security card, and proof of address.

Sincerely,

{{CLIENT_NAME}}`,
  },
  {
    code: "PPL_R1",
    name: "PPL R1",
    round: 1,
    category: "Bancarrota · Charge-off · Colección",
    fileName: "PPL R1.pdf",
    bodyText: `{{CLIENT_NAME}}
{{CLIENT_ADDRESS}}
SSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}

{{RECIPIENT_NAME}}
{{RECIPIENT_ADDRESS}}

{{DATE}}

RE: REQUEST FOR VERIFICATION AND VALIDATION OF DEROGATORY ACCOUNT(S)

To Whom It May Concern:

I am formally exercising my rights under the Fair Credit Reporting Act (15 U.S.C. § 1681i) and Fair Debt Collection Practices Act (15 U.S.C. § 1692g) regarding the following inaccurate and unverified account(s) appearing on my credit report:

{{ACCOUNTS_LIST}}

Reason: {{REASON}}
Instruction: {{INSTRUCTION}}

Please provide complete method of verification and documentary validation including original signed contract, full payment ledger, and proof of legal authority to report or collect. If you are unable to verify every field with 100% accuracy within 30 days, you are legally required to delete these item(s) permanently from my credit report.

Enclosed please find copies of my identification, Social Security card, and proof of current residence.

Sincerely,

{{CLIENT_NAME}}`,
  },
  {
    code: "PPL_AGRESIVO_R2",
    name: "PPL AGRESIVO R2",
    round: 2,
    category: "Bancarrota · Charge-off · Colección",
    fileName: "PPL AGRESIVO R2.pdf",
    bodyText: `{{CLIENT_NAME}}
{{CLIENT_ADDRESS}}
SSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}

{{RECIPIENT_NAME}}
{{RECIPIENT_ADDRESS}}

{{DATE}}

RE: FINAL NOTICE OF NON-RESPONSE — FAILURE TO VALIDATE ALLEGED DEBT
Accounts:
{{ACCOUNTS_LIST}}

To Whom It May Concern:

This is my FINAL NOTICE regarding your continued reporting of the unverified account(s) listed above. Despite previous dispute notices, you have failed to provide verifiable documentation proving the accuracy, completeness, and legal validity of these entries as required by 15 U.S.C. § 1681i, § 1681s-2, and 15 U.S.C. § 1692g.

Reason: {{REASON}}
Instruction: {{INSTRUCTION}}

Continued reporting of unverified and inaccurate information constitutes a willful violation of federal consumer protection law. Demand is hereby made for immediate permanent deletion of the above-referenced account(s) within fifteen (15) days of receipt of this notice to avoid formal complaints with the CFPB and FTC.

Enclosed are copies of my identification, Social Security card, and proof of current address.

Sincerely,

{{CLIENT_NAME}}`,
  },
  {
    code: "UPDATE_LETTER",
    name: "Update letter",
    round: 1,
    category: "Actualización de datos",
    fileName: "Update letter.pdf",
    bodyText: `{{CLIENT_NAME}}
{{CLIENT_ADDRESS}}
SSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}

{{DATE}}

{{RECIPIENT_NAME}}
{{RECIPIENT_ADDRESS}}

RE: FORMAL REQUEST TO CORRECT PERSONAL IDENTIFYING INFORMATION AND REMOVE INACCURATE IDENTIFIERS

To Whom It May Concern:

I am requesting a review and correction of the personal identifying information associated with my {{BUREAU_LABEL}} consumer credit file.

My current legal name and current residential address are:

- Legal Name: {{CLIENT_NAME_PROPER}}
- Current Residential Address: {{CLIENT_ADDRESS_LINE}}

Please investigate the personal identifiers currently appearing in my credit file and remove or correct any information that is inaccurate, misspelled, duplicated, obsolete, or cannot be reasonably verified as belonging to me.

This request includes, but is not limited to:

1. Incorrect or misspelled name variations.
2. Addresses that are inaccurate or incorrectly associated with my identity.
3. Incorrect or unrelated telephone numbers.
4. Employers that are inaccurate or incorrectly associated with my credit file.

I am not requesting the removal of information merely because it is historical if it is accurate and properly associated with me. I am specifically disputing identifiers that are inaccurate, unverifiable, or improperly attributed to my consumer file.

Enclosed are copies of my government-issued photo identification, Social Security card, and a recent utility bill or statement verifying my current residential address.

Please conduct the appropriate review, correct or remove the disputed information as warranted, and provide written confirmation of the results along with an updated copy of my credit report.

Sincerely,

{{CLIENT_NAME}}`,
  },
];

const DEFAULT_CONTRACT = `CONTRATO DE SERVICIOS DE REPARACIÓN DE CRÉDITO

Entre {{AGENCY_NAME}} ("La Agencia") y {{CLIENT_NAME}} ("El Cliente").

1. SERVICIOS: La Agencia asistirá al Cliente en el análisis de sus reportes de crédito de los tres burós (Equifax, Experian y TransUnion), preparación de cartas de disputa personalizadas y seguimiento por rondas cada 30 días.

2. DERECHO DE CANCELACIÓN (CROA): Usted puede cancelar este contrato sin penalidad ni obligación dentro de los tres (3) días hábiles siguientes a la fecha de firma.

3. DOCUMENTACIÓN REQUERIDA: Para procesar las disputas ante los burós y acreedores, el Cliente autoriza y adjunta copia de su identificación oficial con foto, tarjeta del Seguro Social y comprobante de dirección vigente.

4. AUTORIZACIÓN: El Cliente certifica que la información proporcionada es verídica y autoriza a La Agencia a preparar la documentación necesaria en su nombre.

Fecha: {{DATE}}
Cliente: {{CLIENT_NAME}}`;

let seeded = false;

export async function ensureSeeded() {
  if (seeded) return;
  try {
    await prisma.agencyConfig.upsert({
      where: { id: "default" },
      update: {},
      create: {
        id: "default",
        agencyName: "DISPUTA CREDIT",
        brandSubtitle: "SISTEMA DE REPARACIÓN DE CRÉDITO",
        openaiModel: "gpt-4o-mini",
        mailCostPerLetter: 1.8,
      },
    });

    const empCount = await prisma.employee.count();
    if (empCount === 0) {
      const adminEmail =
        process.env.CRM2_ADMIN_EMAIL || "admin@disputacredit.com";
      const adminPass = process.env.CRM2_ADMIN_PASSWORD || "Disputa2026!";
      await prisma.employee.create({
        data: {
          name: "Arismendy",
          email: adminEmail.toLowerCase(),
          passwordHash: await hashPassword(adminPass),
          role: "ADMIN",
          status: "ACTIVE",
        },
      });
    }

    const existingTplCount = await prisma.letterTemplate.count();
    if (existingTplCount === 0) {
      for (const tpl of DEFAULT_TEMPLATES) {
        await prisma.letterTemplate.upsert({
          where: { code: tpl.code },
          update: {},
          create: {
            code: tpl.code,
            name: tpl.name,
            round: tpl.round,
            category: tpl.category,
            isNative: true,
            fileName: tpl.fileName,
            bodyText: tpl.bodyText,
          },
        });
      }

      for (const tpl of MASTER_ENGLISH_TEMPLATES) {
        await prisma.letterTemplate.upsert({
          where: { code: tpl.code },
          update: {},
          create: {
            code: tpl.code,
            name: tpl.name,
            round: tpl.round,
            category: tpl.category,
            isNative: true,
            fileName: `${tpl.code}.pdf`,
            bodyText: tpl.bodyText,
          },
        });
      }

      await syncProDisputeLibrary();
    }

    const contractCount = await prisma.contractTemplate.count();
    if (contractCount === 0) {
      await prisma.contractTemplate.create({
        data: {
          name: "Contrato estándar de reparación de crédito (CROA 3 días)",
          bodyText: DEFAULT_CONTRACT,
          isActive: true,
        },
      });
    }

    seeded = true;
  } catch (err) {
    console.error("ensureSeeded error:", err);
  }
}

export async function syncProDisputeLibrary(): Promise<{ synced: number }> {
  let synced = 0;
  for (const p of PRO_DISPUTE_LIBRARY) {
    await prisma.letterTemplate.upsert({
      where: { code: p.template_id },
      update: {
        name: p.template_name,
        round: p.dispute_round,
        category: p.dispute_category,
        subcategory: p.dispute_subcategory,
        targetEntity: p.target_entity,
        applicableLawsJson: JSON.stringify(p.applicable_laws),
        factualConditionsJson: JSON.stringify(p.factual_conditions),
        requiredFieldsJson: JSON.stringify(p.required_fields),
        optionalFieldsJson: JSON.stringify(p.optional_fields),
        argumentBlocksJson: JSON.stringify(p.argument_blocks),
        evidenceReqsJson: JSON.stringify(p.evidence_requirements),
        requestedActionsJson: JSON.stringify(p.requested_actions),
        prohibitedClaimsJson: JSON.stringify(p.prohibited_claims),
        responseStrategy: p.response_strategy,
        language: p.language,
        version: p.version,
        isActive: p.active_status,
        bodyText: p.bodyText,
      },
      create: {
        code: p.template_id,
        name: p.template_name,
        round: p.dispute_round,
        category: p.dispute_category,
        subcategory: p.dispute_subcategory,
        targetEntity: p.target_entity,
        applicableLawsJson: JSON.stringify(p.applicable_laws),
        factualConditionsJson: JSON.stringify(p.factual_conditions),
        requiredFieldsJson: JSON.stringify(p.required_fields),
        optionalFieldsJson: JSON.stringify(p.optional_fields),
        argumentBlocksJson: JSON.stringify(p.argument_blocks),
        evidenceReqsJson: JSON.stringify(p.evidence_requirements),
        requestedActionsJson: JSON.stringify(p.requested_actions),
        prohibitedClaimsJson: JSON.stringify(p.prohibited_claims),
        responseStrategy: p.response_strategy,
        language: p.language,
        version: p.version,
        isActive: p.active_status,
        isNative: true,
        fileName: `${p.template_id}.pdf`,
        bodyText: p.bodyText,
      },
    });
    synced++;
  }
  return { synced };
}
