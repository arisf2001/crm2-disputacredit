/**
 * Resolves a requested template code against ONLY the currently existing
 * templates in LetterTemplate. Never falls back to a deleted template.
 */
export function resolveActiveTemplateCode(
  requestedCode: string | null | undefined,
  category: string,
  round: number,
  availableCodes: Set<string>
): string | null {
  if (availableCodes.size === 0) return null;
  if (requestedCode && availableCodes.has(requestedCode)) {
    return requestedCode;
  }

  const candidates: string[] = [];

  if (round >= 3) {
    candidates.push("PRO_R3_UNRESOLVED", "PRO_R2_MOV", "MASTER_S03", "MASTER_S01");
  } else if (round === 2) {
    candidates.push(
      "PRO_R2_VERIFIED",
      "PRO_R2_MOV",
      "MASTER_S01",
      "MASTER_S02",
      "MASTER_S06",
      "PPL_AGRESIVO_R2"
    );
  }

  switch (category) {
    case "CHARGE_OFF":
      candidates.push("PRO_C07_R1", "MASTER_P07", "PPL_R1");
      break;
    case "COLLECTION":
      candidates.push("PRO_E01_R1", "MASTER_P08", "PPL_R1");
      break;
    case "LATE_PAYMENT":
      candidates.push("PRO_B01_R1", "MASTER_P05", "LATEPAYMENT_R1", "PPL_R1");
      break;
    case "HARD_INQUIRY":
      candidates.push("PRO_A06_R1", "MASTER_P09", "INQUIRIES_R1");
      break;
    case "CLOSED_ACCOUNT":
      candidates.push("PRO_D06_R1", "PRO_C05_R1", "MASTER_P10", "MASTER_P07", "PPL_R1");
      break;
    case "PERSONAL_INFO":
      candidates.push("PRO_A07_R1", "MASTER_P01", "UPDATE_LETTER");
      break;
    default:
      candidates.push("PRO_F07_R1", "PRO_A01_R1", "MASTER_P02", "MASTER_P04", "MASTER_P07", "MASTER_P08", "PPL_R1");
      break;
  }

  for (const c of candidates) {
    if (availableCodes.has(c)) return c;
  }

  // Prefer any non-UPDATE_LETTER template as last resort
  for (const code of availableCodes) {
    if (code !== "UPDATE_LETTER") return code;
  }

  return Array.from(availableCodes)[0] || null;
}
