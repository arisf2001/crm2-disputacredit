"""CRM3 dispute engine.

The engine is a pure, deterministic planner: it never writes to a database and
never calls an LLM. It receives the consumer file, the active template catalog
and the prior bureau responses, then returns a complete dispute plan that the
CRM can preview, approve and persist.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .letter_facts import (
    BUREAU_INFO,
    build_precision_letter_fields,
    bureau_display_name,
    is_delinquent_category,
    normalize_creditor,
)

LIBRARY_PATH = Path(__file__).with_name("library.json")

with LIBRARY_PATH.open(encoding="utf-8") as fh:
    _LIBRARY = json.load(fh)

TEMPLATES: list[dict[str, Any]] = _LIBRARY["templates"]
LEGAL_PROVISIONS: dict[str, Any] = _LIBRARY["legalProvisions"]
TEMPLATE_MAP: dict[str, dict[str, Any]] = {t["template_id"]: t for t in TEMPLATES}
ALL_CODES: set[str] = set(TEMPLATE_MAP)

REGULATOR_RECIPIENT = {
    "name": "Consumer Financial Protection Bureau",
    "address": "1700 G Street NW\nWashington, DC 20552",
}


def _value(item: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in item and item[key] is not None:
            return item[key]
    return default


def normalize_item(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(_value(item, "id", default="")),
        "reportId": _value(item, "reportId", "report_id"),
        "clientId": _value(item, "clientId", "client_id"),
        "bureau": str(_value(item, "bureau", default="")).upper(),
        "creditorName": str(_value(item, "creditorName", "creditor_name", default="")),
        "creditorAddress": _value(item, "creditorAddress", "creditor_address"),
        "accountNumber": _value(item, "accountNumber", "account_number"),
        "category": str(_value(item, "category", default="")).upper(),
        "accountType": _value(item, "accountType", "account_type"),
        "statusText": _value(item, "statusText", "status_text"),
        "balance": _value(item, "balance"),
        "pastDue": _value(item, "pastDue", "past_due"),
        "dateOpened": _value(item, "dateOpened", "date_opened"),
        "dateClosed": _value(item, "dateClosed", "date_closed"),
        "dofd": _value(item, "dofd"),
        "dla": _value(item, "dla"),
        "lastPaymentDate": _value(item, "lastPaymentDate", "last_payment_date"),
        "lastReported": _value(item, "lastReported", "last_reported"),
        "lastVerified": _value(item, "lastVerified", "last_verified"),
        "reason": _value(item, "reason"),
        "instruction": _value(item, "instruction"),
        "isDisputable": bool(_value(item, "isDisputable", "is_disputable", default=True)),
        "selected": bool(_value(item, "selected", default=True)),
        "targetEntity": _value(item, "targetEntity", "target_entity"),
        "templateType": _value(item, "templateType", "template_type"),
    }


def normalize_response(response: dict[str, Any]) -> dict[str, Any]:
    return {
        "round": int(_value(response, "round", default=1)),
        "bureau": str(_value(response, "bureau", default="UNKNOWN")).upper(),
        "outcome": str(_value(response, "outcome", default="PENDING_REVIEW")).upper(),
        "notes": _value(response, "notes"),
        "receivedAt": _value(response, "receivedAt", "received_at", default=""),
    }


def is_original_creditor_bank(creditor_name: str | None) -> bool:
    return bool(
        re.search(
            r"\b(jpmcb|chase|wfbna|wells fargo|capital one|comenity|synchrony|citibank|discover|amex|american express|bank of america|barclays|us bank|pnc|td bank|mohela|navient|nelnet|dept of ed|dofed|ally|toyota|honda|ford credit|sofi)\b",
            creditor_name or "",
            re.I,
        )
    )


def is_positive_good_standing_account(item: dict[str, Any]) -> bool:
    if item.get("category") in {"HARD_INQUIRY", "PERSONAL_INFO"}:
        return False
    status = (item.get("statusText") or "").lower()
    has_good_status = bool(
        re.search(r"\bopen\b|\bpaid\b|\bclosed\b|\bcurrent\b|\bpays as agreed\b|\bpaid as agreed\b|\bnever late\b|\bgood standing\b", status)
    )
    has_current_or_paid = bool(
        re.search(r"\bcurrent\b|\bpays as agreed\b|\bpaid as agreed\b|\bnever late\b|\bgood standing\b|\bpaid in full\b", status)
        or (re.search(r"\bpaid\b", status) and not re.search(r"\bpaid\s+collection\b|\bpaid\s+charge[\s-]?off\b", status))
    )
    has_any_late = bool(
        re.search(r"30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]|120d\s*:\s*[1-9]", status)
        or (
            re.search(r"\blate\b", status)
            and not re.search(r"\bnever late\b", status)
            and not re.search(r"late\s*:\s*30d\s*:\s*0\s+60d\s*:\s*0\s+90d\s*:\s*0", status)
        )
    )
    no_derog = not re.search(
        r"charge[\s-]?off|collection|delinquent|past due|derogatory|repossession|bankruptcy|foreclosure|settled for less|profit and loss|written off",
        status,
    )
    past_due = (item.get("pastDue") or "").strip()
    zero_past_due = not past_due or bool(re.match(r"^\$?0(\.00)?$", past_due))
    return has_good_status and has_current_or_paid and not has_any_late and no_derog and zero_past_due


def _pick(candidates: list[str], available_codes: set[str]) -> str:
    for code in candidates:
        if code in available_codes:
            return code
    for code in sorted(available_codes, key=lambda c: (not c.startswith("PRO_"), c)):
        if code != "UPDATE_LETTER":
            return code
    return next(iter(available_codes), "PRO_C07_R1")


def select_best_pro_template(
    *,
    item: dict[str, Any],
    all_client_items: list[dict[str, Any]],
    round_number: int,
    target_entity: str | None = None,
    prior_responses: list[dict[str, Any]] | None = None,
    available_codes: set[str] | None = None,
) -> dict[str, Any]:
    available = set(available_codes or ALL_CODES)
    prior = prior_responses or []
    detected_issues: list[str] = []

    if is_positive_good_standing_account(item):
        return {
            "code": "",
            "targetEntity": "CRA",
            "detectedIssues": ["Positive open account in good standing (0 lates, Current)"],
            "shouldDispute": False,
            "skipReason": "Cuenta positiva abierta al día sin atrasos ni errores verificables; no debe disputarse.",
        }

    target = target_entity or item.get("targetEntity") or "CRA"
    status = (item.get("statusText") or "").lower()
    category = (item.get("category") or "").upper()
    is_bank = is_original_creditor_bank(item.get("creditorName"))

    if target == "DEBT_COLLECTOR" and not is_bank:
        detected_issues.append("Third-party debt collector direct communication")
        return {
            "code": _pick(["PRO_E07_DC", "PRO_DC_DISPUTE"], available),
            "targetEntity": "DEBT_COLLECTOR",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    if target == "FURNISHER":
        detected_issues.append("Direct furnisher dispute under FCRA §623(a)(8) & Reg V 12 CFR §1022.43")
        if re.search(r"authorized user", status, re.I):
            return {
                "code": _pick(["PRO_FURN_ECOA", "PRO_FURN_DIRECT"], available),
                "targetEntity": "FURNISHER",
                "detectedIssues": detected_issues,
                "shouldDispute": True,
            }
        return {
            "code": _pick(["PRO_FURN_DIRECT"], available),
            "targetEntity": "FURNISHER",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    if target == "REGULATOR":
        detected_issues.append("Formal CFPB / State AG escalation after unresolved prior rounds")
        return {
            "code": _pick(["PRO_ESCALATION_CFPB", "PRO_R3_UNRESOLVED"], available),
            "targetEntity": "REGULATOR",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    if round_number >= 3:
        detected_issues.append("Persistent unresolved inaccuracy after Rounds 1 & 2")
        return {
            "code": _pick(["PRO_R3_UNRESOLVED", "PRO_R2_MOV", "MASTER_S03"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    if round_number == 2:
        last_response = next(
            (r for r in prior if r.get("bureau") == item.get("bureau")),
            prior[0] if prior else None,
        )
        outcome = (last_response or {}).get("outcome")
        if outcome in {"VERIFIED", "NO_CHANGE"}:
            detected_issues.append("Prior R1 marked Verified without resolving factual discrepancy")
            return {
                "code": _pick(["PRO_R2_VERIFIED", "PRO_R2_MOV", "MASTER_S01"], available),
                "targetEntity": "CRA",
                "detectedIssues": detected_issues,
                "shouldDispute": True,
            }
        if outcome in {"MODIFIED", "INCOMPLETE"}:
            detected_issues.append("Partial correction in R1; remaining fields unresolved")
            return {
                "code": _pick(["PRO_R2_PARTIAL", "MASTER_S02"], available),
                "targetEntity": "CRA",
                "detectedIssues": detected_issues,
                "shouldDispute": True,
            }
        if outcome == "INSUFFICIENT_INFO":
            detected_issues.append("Improper frivolous / insufficient-info determination")
            return {
                "code": _pick(["PRO_R2_FRIVOLOUS", "MASTER_S05"], available),
                "targetEntity": "CRA",
                "detectedIssues": detected_issues,
                "shouldDispute": True,
            }
        detected_issues.append("Round 2 follow-up / Method of Verification")
        return {
            "code": _pick(["PRO_R2_MOV", "PRO_R2_VERIFIED", "MASTER_S03"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    if category == "HARD_INQUIRY":
        detected_issues.append("Unauthorized hard inquiry lacking permissible purpose (§604)")
        return {
            "code": _pick(["PRO_A06_R1", "MASTER_P09", "INQUIRIES_R1"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "PERSONAL_INFO":
        detected_issues.append("Inaccurate personal identifying information")
        return {
            "code": _pick(["PRO_A07_R1", "MASTER_P01", "UPDATE_LETTER"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "BANKRUPTCY" or re.search(r"bankruptcy|chapter 7|chapter 13", status):
        detected_issues.append("Bankruptcy / discharged account reporting error")
        return {
            "code": _pick(["PRO_F03_R1", "MASTER_P10"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "REPOSSESSION" or re.search(r"repossession|repo\b", status):
        detected_issues.append("Repossession reporting error")
        return {
            "code": _pick(["PRO_C08_R1", "PRO_C07_R1", "MASTER_P07"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if re.search(r"medical|hospital|clinic|radiology|ambulance", item.get("creditorName") or "", re.I):
        detected_issues.append("Medical debt collection reporting inaccuracy")
        return {
            "code": _pick(["PRO_F01_R1", "PRO_E01_R1", "MASTER_P08"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if re.search(
        r"mohela|navient|nelnet|dept of ed|dofed|student loan",
        item.get("creditorName") or "",
        re.I,
    ):
        detected_issues.append("Student loan reporting inaccuracy")
        return {
            "code": _pick(["PRO_F02_R1", "PRO_B01_R1", "MASTER_P05"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "COLLECTION" and not is_bank:
        if re.search(r"paid|settled", status) and item.get("balance") and not re.match(
            r"^\$?0(\.00)?$", item["balance"].strip()
        ):
            detected_issues.append("Paid collection still reporting balance")
            return {
                "code": _pick(["PRO_E02_R1", "MASTER_P08"], available),
                "targetEntity": "CRA",
                "detectedIssues": detected_issues,
                "shouldDispute": True,
            }
        if not item.get("dofd"):
            detected_issues.append("Missing verified DOFD on collection tradeline")
        detected_issues.append("Third-party collection account discrepancy")
        return {
            "code": _pick(["PRO_E01_R1", "PRO_E04_R1", "MASTER_P08"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "CHARGE_OFF" or re.search(r"charge[\s-]?off", status):
        if not item.get("dofd"):
            detected_issues.append("Omitted DOFD on charge-off (§605(c))")
        detected_issues.append("Charge-off status/balance/dates discrepancy")
        return {
            "code": _pick(["PRO_C07_R1", "MASTER_P07"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "LATE_PAYMENT" or re.search(r"30d\s*:\s*[1-9]|60d\s*:\s*[1-9]|90d\s*:\s*[1-9]", status):
        detected_issues.append("Late-payment history discrepancy")
        return {
            "code": _pick(["PRO_B01_R1", "PRO_B04_R1", "MASTER_P05"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }
    if category == "CLOSED_ACCOUNT" or re.search(r"\bclosed\b", status):
        detected_issues.append("Closed account status / closure-date discrepancy")
        return {
            "code": _pick(["PRO_D06_R1", "PRO_C05_R1", "MASTER_P10"], available),
            "targetEntity": "CRA",
            "detectedIssues": detected_issues,
            "shouldDispute": True,
        }

    detected_issues.append("Cross-bureau / tradeline accuracy discrepancy")
    return {
        "code": _pick(["PRO_F07_R1", "PRO_C01_R1", "MASTER_P13"], available),
        "targetEntity": "CRA",
        "detectedIssues": detected_issues,
        "shouldDispute": True,
    }


def validate_dispute_quality(
    *,
    letter_text: str,
    template_code: str,
    target_entity: str,
    round_number: int,
    items: list[dict[str, Any]],
    docs: list[dict[str, Any]],
    prior_responses: list[dict[str, Any]] | None = None,
    consumer_confirmed_payment: bool = False,
    has_identity_theft_report: bool = False,
) -> dict[str, Any]:
    violations: list[dict[str, str]] = []
    missing_info: list[str] = []
    low = letter_text.lower()
    doc_types = {d.get("type") for d in docs}

    def add(rule: str, severity: str, message: str) -> None:
        violations.append({"rule": rule, "severity": severity, "message": message})

    if re.search(r"date of last activity.{0,40}(same as|equals|is the)\s+last reported", letter_text, re.I):
        add("NO_CONFUSE_DLA_LAST_REPORTED", "BLOCKER", "La carta confunde Date of Last Activity (DLA) con Last Reported.")

    if re.search(r"last verified.{0,40}(means|equals|shows)\s+(payment|consumer|account)\s+activity", letter_text, re.I):
        add("NO_CONFUSE_LAST_VERIFIED", "BLOCKER", "La carta confunde Last Verified con actividad del consumidor.")

    if (
        template_code == "PRO_A02_R1"
        or re.search(r"1681c-2|§\s*605b|victim of identity theft", letter_text, re.I)
    ) and not has_identity_theft_report and not any(
        re.search(r"police|ftc|theft|affidavit", d.get("fileName") or "", re.I) for d in docs
    ):
        add("NO_FRAUD_WITHOUT_EVIDENCE", "BLOCKER", "Se invoca robo de identidad / FCRA §605B sin reporte policial o FTC Identity Theft Report adjunto.")
        missing_info.append("FTC Identity Theft Report o reporte policial requerido para invocar FCRA §605B.")

    if (
        template_code == "PRO_B02_R1"
        or re.search(r"\bpayment was (made|sent|tendered)\b", letter_text, re.I)
    ) and not consumer_confirmed_payment and not any(
        re.search(r"receipt|statement|payment|bank|check|paid|settlement", d.get("fileName") or "", re.I)
        for d in docs
    ):
        add("NO_PAYMENT_CLAIM_WITHOUT_PROOF", "BLOCKER", "Afirma pago realizado sin comprobante bancario/recibo ni confirmación expresa del consumidor.")
        missing_info.append("Comprobante de pago, estado bancario o declaración expresa del consumidor.")

    if len([d for d in docs if d.get("type") != "SIGNATURE"]) == 0:
        if re.search(r"enclosed.{0,40}(photo identification|government id|utility bill|ssn)", letter_text, re.I):
            add("NO_PHANTOM_ATTACHMENTS", "BLOCKER", "La carta afirma incluir documentos adjuntos que no existen en el expediente del cliente.")
        missing_info.append("Faltan documentos de identificación/dirección del cliente en el expediente.")
    else:
        if "ID_FRONT" not in doc_types:
            missing_info.append("Falta identificación oficial (ID_FRONT) en el expediente.")
        if "PROOF_OF_ADDRESS" not in doc_types:
            missing_info.append("Falta comprobante de dirección (PROOF_OF_ADDRESS) en el expediente.")

    positive_items = [i for i in items if is_positive_good_standing_account(i)]
    if positive_items:
        add(
            "NO_DISPUTE_POSITIVE_ACCOUNTS",
            "BLOCKER",
            "Cuenta(s) positiva(s) abierta(s) al día sin atrasos incluida(s): "
            + ", ".join(i.get("creditorName") or "Unknown" for i in positive_items)
            + ".",
        )

    if re.search(r"original signed contract is required by (federal )?law|wet[- ]ink signature.{0,40}required", letter_text, re.I):
        add("NO_FALSE_CONTRACT_REQUIREMENT", "BLOCKER", "Exige contrato original firmado como requisito legal universal inexistente.")

    if target_entity == "CRA" and re.search(r"1692g|fdcpa\s*§?\s*809", letter_text, re.I):
        add("WRONG_LAW_FOR_RECIPIENT", "BLOCKER", "FDCPA §809 (15 U.S.C. §1692g) no aplica a burós de crédito (CRA), solo a debt collectors.")
    if (
        target_entity == "FURNISHER"
        and re.search(r"1692g|fdcpa\s*§?\s*809", letter_text, re.I)
        and any(is_original_creditor_bank(i.get("creditorName")) for i in items)
    ):
        add("WRONG_LAW_FOR_ORIGINAL_CREDITOR", "BLOCKER", "FDCPA §809 no aplica a bancos/acreedores originales cobrando su propia deuda.")
    if target_entity == "CRA" and re.search(r"15 u\.s\.c\.\s*§?\s*1666\b|fair credit billing act", letter_text, re.I):
        add("WRONG_LAW_FCBA_TO_CRA", "BLOCKER", "FCBA (15 U.S.C. §1666) aplica a emisores de tarjetas (Furnishers), no a burós (CRA).")
    if re.search(r"metro\s*2.{0,30}(federal law|statute|required by law)", letter_text, re.I):
        add("METRO2_NOT_FEDERAL_LAW", "BLOCKER", "Metro 2 es un estándar técnico de industria, nunca una ley federal.")

    if re.search(r"\bin the same month\b|\balso (shows|reports|indicates)\b|\bboth (show|report|indicate)\b", low):
        add("NO_SELF_DEFEATING_AGREEMENT", "WARNING", "Se citó otro buró que coincide con el dato negativo en lugar de contradecirlo.")

    if target_entity in {"FURNISHER", "DEBT_COLLECTOR"}:
        without_address = [
            i for i in items if not (i.get("creditorAddress") or "").strip()
        ]
        if without_address:
            add(
                "MISSING_RECIPIENT_ADDRESS",
                "BLOCKER",
                "Falta la dirección postal del acreedor/cobrador; la carta directa no puede enviarse sin destinatario verificable.",
            )
            missing_info.append(
                "Dirección postal de disputas del acreedor/cobrador requerida para la carta directa."
            )
        if all(not i.get("accountNumber") for i in items):
            missing_info.append(
                "Falta número de cuenta del acreedor/cobrador para identificar la partida."
            )

    if prior_responses and any((r.get("outcome") or "").upper() == "DELETED" for r in prior_responses):
        add("NO_REPEAT_RESOLVED_ITEMS", "WARNING", "Existen respuestas previas marcadas como DELETED; verificar que no se re-dispute una cuenta ya eliminada.")

    has_blocker = any(v["severity"] == "BLOCKER" for v in violations)
    return {"violations": violations, "missingInfo": missing_info, "passed": not has_blocker}


def target_entities_for(
    item: dict[str, Any],
    round_number: int,
    options: dict[str, Any] | None = None,
    prior_responses: list[dict[str, Any]] | None = None,
) -> list[str]:
    opts = options or {}
    prior = prior_responses or []
    targets: set[str] = set()
    explicit = item.get("targetEntity")
    explicit_target = explicit if explicit in {"FURNISHER", "DEBT_COLLECTOR", "REGULATOR"} else None

    targets.add("CRA")
    if explicit_target:
        targets.add(explicit_target)

    if item.get("category") in {"HARD_INQUIRY", "PERSONAL_INFO"}:
        return sorted(targets)

    is_bank = is_original_creditor_bank(item.get("creditorName"))
    collection = item.get("category") == "COLLECTION" or bool(
        re.search(r"collection", item.get("statusText") or "", re.I)
    )
    include_furnisher = opts.get("includeFurnisher", round_number >= 2)
    include_debt_collector = opts.get("includeDebtCollector", round_number >= 2)

    if include_furnisher and is_bank:
        targets.add("FURNISHER")
    if include_debt_collector and collection and not is_bank:
        targets.add("DEBT_COLLECTOR")

    unresolved = any((r.get("outcome") or "").upper() != "DELETED" for r in prior)
    if opts.get("includeRegulator", True) and round_number >= 3 and unresolved:
        targets.add("REGULATOR")

    return sorted(targets)


def _format_client_address(client: dict[str, Any]) -> str:
    line1 = " ".join(
        part for part in [client.get("address"), client.get("apartment")] if part
    )
    state_zip = " ".join(part for part in [client.get("state"), client.get("zip")] if part)
    line2 = ", ".join(part for part in [client.get("city"), state_zip] if part)
    return "\n".join(part for part in [line1, line2] if part) or "Address on file"


def _applicable_laws_for(target: str) -> list[str]:
    if target == "CRA":
        return ["FCRA § 611 (15 U.S.C. § 1681i)"]
    if target == "DEBT_COLLECTOR":
        return ["FDCPA § 809 (15 U.S.C. § 1692g)", "FCRA § 623 (15 U.S.C. § 1681s-2)"]
    if target == "FURNISHER":
        return ["FCRA § 623(a)(8) (15 U.S.C. § 1681s-2(a)(8))", "Reg V 12 C.F.R. § 1022.43"]
    return ["FCRA § 611 (15 U.S.C. § 1681i)", "FCRA § 623 (15 U.S.C. § 1681s-2)"]


def _group_key(target: str, item: dict[str, Any], template_code: str, grouping_mode: str) -> str:
    if target == "CRA":
        if grouping_mode == "BY_ACCOUNT":
            return f"CRA::{item.get('bureau')}::{item.get('id')}"
        return f"CRA::{item.get('bureau')}::{template_code}"
    if target == "REGULATOR":
        return f"REGULATOR::CFPB::{item.get('bureau')}::{template_code}"
    return f"{target}::{normalize_creditor(item.get('creditorName'))}::{item.get('bureau')}::{template_code}"


def _recipient_for(target: str, item: dict[str, Any]) -> dict[str, Any]:
    if target == "CRA":
        info = BUREAU_INFO.get(item.get("bureau") or "")
        return {
            "recipientType": "BUREAU",
            "name": (info or {}).get("name") or item.get("bureau") or "Bureau",
            "address": (info or {}).get("address") or "Address on file",
            "bureau": item.get("bureau"),
        }
    if target == "REGULATOR":
        return {
            "recipientType": "REGULATOR",
            "name": REGULATOR_RECIPIENT["name"],
            "address": REGULATOR_RECIPIENT["address"],
            "bureau": None,
        }
    return {
        "recipientType": "CREDITOR",
        "name": item.get("creditorName") or "Creditor",
        "address": item.get("creditorAddress") or "Address on file",
        "bureau": item.get("bureau"),
    }


def _letter_title(
    target: str,
    template_code: str,
    round_number: int,
    item: dict[str, Any],
    client: dict[str, Any],
    template_name: str = "",
) -> str:
    label = re.sub(r"\s*\(R\d+\s+[A-Z_]+\)\s*$", "", template_name or template_code).strip()
    if target == "CRA":
        bureau = {"EQUIFAX": "Equifax", "EXPERIAN": "Experian", "TRANSUNION": "TransUnion"}.get(
            item.get("bureau") or "", "Bureau"
        )
        return f"{label} — {bureau} (Ronda {round_number})"
    if target == "REGULATOR":
        return f"{label} — Queja CFPB (Ronda {round_number})"
    safe = re.sub(r"[^A-Za-z0-9 ._-]", "", item.get("creditorName") or "Creditor")[:42]
    return f"{label} — {safe} (Ronda {round_number})"


def _render_template(template: str, fields: dict[str, str]) -> str:
    rendered = template
    for key, value in fields.items():
        rendered = rendered.replace("{{" + key + "}}", value)
    return rendered


def normalize_template(template: dict[str, Any]) -> dict[str, Any]:
    return {
        "code": template.get("code")
        or template.get("template_id")
        or template.get("template_code")
        or "",
        "name": template.get("name") or template.get("template_name") or "",
        "category": template.get("category") or template.get("dispute_category") or "",
        "subcategory": template.get("subcategory")
        or template.get("dispute_subcategory")
        or "",
        "targetEntity": template.get("targetEntity")
        or template.get("target_entity")
        or "CRA",
        "round": int(template.get("round") or template.get("dispute_round") or 1),
        "bodyText": template.get("bodyText") or template.get("body_text") or "",
    }


def build_dispute_plan(
    *,
    client: dict[str, Any],
    templates: list[dict[str, Any]] | None = None,
    options: dict[str, Any] | None = None,
) -> dict[str, Any]:
    opts = options or {}
    source_templates = templates if templates is not None else [
        {
            "code": t["template_id"],
            "name": t["template_name"],
            "category": t["dispute_category"],
            "subcategory": t["dispute_subcategory"],
            "targetEntity": t["target_entity"],
            "round": t["dispute_round"],
            "bodyText": t["bodyText"],
        }
        for t in TEMPLATES
    ]
    catalog = [normalize_template(t) for t in source_templates]
    template_map = {t["code"]: t for t in catalog}
    available_codes = set(template_map)
    round_number = int(client.get("currentRound") or client.get("current_round") or 1)
    grouping_mode = str(opts.get("groupingMode") or "AUTO").upper()
    prior_responses = [
        normalize_response(r)
        for r in (client.get("responses") or [])
        if int(_value(r, "round", default=1)) < round_number
    ]
    prior_responses.sort(key=lambda r: int(r.get("round") or 0), reverse=True)
    all_items = [normalize_item(i) for i in (client.get("items") or [])]
    documents = [dict(d) for d in (client.get("documents") or [])]
    if opts.get("attachedDocTypes"):
        documents = [d for d in documents if d.get("type") in opts["attachedDocTypes"]]

    today = opts.get("today")
    if isinstance(today, str):
        today = datetime.fromisoformat(today)
    today = today or datetime.now(timezone.utc)
    today_str = today.strftime("%B %-d, %Y")
    client_address = _format_client_address(client)
    previous_dispute_date = None
    last_round = client.get("lastRoundFinishedAt") or client.get("last_round_finished_at")
    if last_round:
        if isinstance(last_round, str):
            try:
                last_round = datetime.fromisoformat(last_round.replace("Z", "+00:00"))
            except ValueError:
                last_round = None
        if last_round:
            previous_dispute_date = last_round.strftime("%B %-d, %Y")

    disputable_items = [
        item for item in all_items if item.get("isDisputable") is not False and item.get("selected") is not False
    ]

    grouped: dict[str, dict[str, Any]] = {}
    skipped: list[dict[str, Any]] = []

    for item in disputable_items:
        if (item.get("bureau") or "") not in BUREAU_INFO:
            skipped.append(
                {
                    "itemId": item.get("id"),
                    "creditorName": item.get("creditorName"),
                    "bureau": item.get("bureau"),
                    "targetEntity": "CRA",
                    "reason": "La partida no tiene un buró válido (EQUIFAX/EXPERIAN/TRANSUNION).",
                }
            )
            continue
        targets = target_entities_for(item, round_number, opts, prior_responses)
        if not targets:
            skipped.append(
                {
                    "itemId": item.get("id"),
                    "creditorName": item.get("creditorName"),
                    "bureau": item.get("bureau"),
                    "targetEntity": "CRA",
                    "reason": "No aplica un destinatario de disputa para esta partida en la ronda actual.",
                }
            )
            continue

        for target in targets:
            selection = select_best_pro_template(
                item=item,
                all_client_items=all_items,
                round_number=round_number,
                target_entity=target,
                prior_responses=prior_responses,
                available_codes=available_codes,
            )
            if not selection["shouldDispute"] or not selection["code"]:
                skipped.append(
                    {
                        "itemId": item.get("id"),
                        "creditorName": item.get("creditorName"),
                        "bureau": item.get("bureau"),
                        "targetEntity": target,
                        "reason": selection.get("skipReason") or "Sin fundamento verificable para disputar.",
                    }
                )
                continue

            key = _group_key(target, item, selection["code"], grouping_mode)
            group = grouped.setdefault(
                key,
                {"target": target, "templateCode": selection["code"], "items": []},
            )
            if all(existing.get("id") != item.get("id") for existing in group["items"]):
                group["items"].append(item)

    letters: list[dict[str, Any]] = []
    missing_info: list[str] = []
    violations: list[dict[str, str]] = []
    warnings: list[str] = []

    for key, group in grouped.items():
        template = template_map.get(group["templateCode"])
        if not template:
            warnings.append(f"Plantilla {group['templateCode']} no está activa; se omite el grupo {key}.")
            continue
        if template.get("targetEntity") != group["target"]:
            warnings.append(
                f"Plantilla {group['templateCode']} no corresponde al destinatario {group['target']}; se omite el grupo {key}."
            )
            continue

        primary = group["items"][0]
        recipient = _recipient_for(group["target"], primary)
        fields = build_precision_letter_fields(
            template_code=group["templateCode"],
            bureau=recipient["bureau"] or primary.get("bureau") or "",
            group_items=group["items"],
            all_client_items=all_items,
            client_name=client.get("fullName") or client.get("full_name") or "Consumer",
            client_address=client_address,
            client_ssn4=client.get("ssnLast4") or client.get("ssn_last4") or "XXXX",
            client_dob=client.get("dob") or "On file",
            today_str=today_str,
            docs=documents,
            previous_dispute_date=previous_dispute_date,
            target_entity=group["target"],
        )
        if group["target"] != "CRA":
            bureau_label = bureau_display_name(primary.get("bureau") or "")
            for field_name in (
                "ACCOUNTS_LIST",
                "DISPUTE_REASON",
                "REASON",
                "INSTRUCTION",
                "REPORTED_INFORMATION",
                "CORRECT_INFORMATION",
                "REQUESTED_CORRECTION",
            ):
                value = fields[field_name]
                if group["target"] == "REGULATOR":
                    value = (
                        value.replace(f"{bureau_label} reports", "The furnisher reports")
                        .replace(f"{bureau_label}'s reporting", "the furnisher's reporting")
                        .replace(f"{bureau_label} consumer file", "the consumer file")
                    )
                else:
                    value = (
                        value.replace(f"{bureau_label} reports", "Your institution reports")
                        .replace(f"{bureau_label}'s reporting", "your institution's reporting")
                        .replace(f"{bureau_label} consumer file", "your institution's records")
                    )
                fields[field_name] = (
                    value.replace(bureau_label, recipient["name"])
                    .replace(f"{recipient['name']} Reported Status", "Reported Status")
                    .replace(f"{bureau_label} Reported Status", "Reported Status")
                )
            fields["RECIPIENT_NAME"] = recipient["name"].upper()
            fields["RECIPIENT_ADDRESS"] = recipient["address"].upper()
            fields["BUREAU_NAME"] = recipient["name"].upper()
            fields["BUREAU_ADDRESS"] = recipient["address"].upper()

            if group["target"] == "REGULATOR":
                for field_name in (
                    "DISPUTE_REASON",
                    "REASON",
                    "INSTRUCTION",
                    "CORRECT_INFORMATION",
                    "REQUESTED_CORRECTION",
                ):
                    fields[field_name] = (
                        fields[field_name]
                        .replace(
                            f"I request that {recipient['name']} conduct a reasonable reinvestigation of the following disputed fields:",
                            "I request that the Consumer Financial Protection Bureau review this complaint and direct the responsible furnisher and consumer reporting agency to correct the following disputed fields:",
                        )
                        .replace(
                            "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension.",
                            "Please review this complaint and coordinate with the responsible furnisher and consumer reporting agency to correct the inaccurate reporting.",
                        )
                        .replace(
                            "Please provide the written investigation results and an updated copy of my consumer report.",
                            "Please provide the complaint response and confirm the corrective action taken.",
                        )
                        .replace(
                            "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please modify or delete the affected information as required by the FCRA.",
                            "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please direct the responsible furnisher or consumer reporting agency to modify or delete the affected information as required by the FCRA.",
                        )
                        .replace(
                            "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information.",
                            "I reserve the right to request the procedure used to determine the accuracy and completeness of the disputed information.",
                        )
                    )
            elif group["target"] == "FURNISHER":
                for field_name in (
                    "DISPUTE_REASON",
                    "REASON",
                    "INSTRUCTION",
                    "CORRECT_INFORMATION",
                    "REQUESTED_CORRECTION",
                ):
                    fields[field_name] = (
                        fields[field_name]
                        .replace(
                            f"I request that {recipient['name']} conduct a reasonable reinvestigation of the following disputed fields:",
                            f"I request that {recipient['name']} conduct an investigation of the following disputed fields:",
                        )
                        .replace(
                            "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension.",
                            "Please complete the investigation within the period prescribed by FCRA § 623(a)(8) and 12 C.F.R. § 1022.43, generally 30 days from receipt of this dispute, subject to any legally permitted extension.",
                        )
                        .replace(
                            "Please provide the written investigation results and an updated copy of my consumer report.",
                            "Please provide the written investigation results and notify the consumer reporting agencies of any correction.",
                        )
                        .replace(
                            "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information.",
                            "If you determine that any disputed information is accurate, please identify the specific records you relied on.",
                        )
                    )
            elif group["target"] == "DEBT_COLLECTOR":
                for field_name in (
                    "DISPUTE_REASON",
                    "REASON",
                    "INSTRUCTION",
                    "CORRECT_INFORMATION",
                    "REQUESTED_CORRECTION",
                ):
                    fields[field_name] = (
                        fields[field_name]
                        .replace(
                            f"I request that {recipient['name']} conduct a reasonable reinvestigation of the following disputed fields:",
                            f"I request that {recipient['name']} provide verification of the following disputed fields:",
                        )
                        .replace(
                            "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension.",
                            "Please provide the verification required by FDCPA § 809(b), 15 U.S.C. § 1692g(b), within 30 days of receipt of this dispute. Until verification is provided, please cease collection of the disputed amount.",
                        )
                        .replace(
                            "Please provide the written investigation results and an updated copy of my consumer report.",
                            "Please provide the verification response in writing, including the name and address of the original creditor and an itemization of the amount claimed.",
                        )
                        .replace(
                            "Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information.",
                            "If you cannot verify the disputed information, please delete the tradeline from my credit files.",
                        )
                    )

        body_text = _render_template(template["bodyText"], fields)
        quality = validate_dispute_quality(
            letter_text=body_text,
            template_code=group["templateCode"],
            target_entity=group["target"],
            round_number=round_number,
            items=group["items"],
            docs=documents,
            prior_responses=prior_responses,
        )
        for info in quality["missingInfo"]:
            if info not in missing_info:
                missing_info.append(info)
        violations.extend(quality["violations"])
        block_reasons = [v["message"] for v in quality["violations"] if v["severity"] == "BLOCKER"]

        letters.append(
            {
                "key": key,
                "title": _letter_title(
                    group["target"],
                    group["templateCode"],
                    round_number,
                    primary,
                    client,
                    template.get("name") or "",
                ),
                "recipientType": recipient["recipientType"],
                "recipientName": recipient["name"],
                "recipientAddress": recipient["address"],
                "bureau": recipient["bureau"],
                "templateCode": group["templateCode"],
                "targetEntity": group["target"],
                "round": round_number,
                "itemIds": [i.get("id") for i in group["items"]],
                "bodyText": body_text,
                "quality": {
                    "modelUsed": "DETERMINISTIC_PRO_ENGINE",
                    "shouldDispute": True,
                    "selectedTemplateCode": group["templateCode"],
                    "targetEntity": group["target"],
                    "round": round_number,
                    "detectedIssues": [
                        f"{i.get('creditorName')}: {i.get('category')}" for i in group["items"]
                    ],
                    "applicableLaws": _applicable_laws_for(group["target"]),
                    "supportingFacts": [
                        f"{i.get('creditorName')} ({i.get('accountNumber') or 'N/A'}) on {i.get('bureau')}: Status={i.get('statusText') or 'N/A'}, DLA={i.get('dla') or 'N/A'}"
                        for i in group["items"]
                    ],
                    "supportingDocuments": [
                        f"{d.get('type')}: {d.get('fileName') or d.get('filename') or ''}"
                        for d in documents
                        if d.get("type") != "SIGNATURE"
                    ],
                    "missingInfo": quality["missingInfo"],
                    "violations": quality["violations"],
                    "passed": quality["passed"],
                },
                "blocked": not quality["passed"],
                "blockReasons": block_reasons,
            }
        )

    order = {"CRA": 0, "FURNISHER": 1, "DEBT_COLLECTOR": 2, "REGULATOR": 3}
    letters.sort(key=lambda l: (order.get(l["targetEntity"], 9), l["title"]))

    return {
        "clientId": client.get("id"),
        "round": round_number,
        "letters": letters,
        "skipped": skipped,
        "stats": {
            "totalItems": len(all_items),
            "disputableItems": len(disputable_items),
            "letters": len(letters),
            "blocked": sum(1 for l in letters if l["blocked"]),
            "skipped": len(skipped),
        },
        "missingInfo": missing_info,
        "violations": violations,
        "nextRoundDueAt": (today + timedelta(days=30)).isoformat(),
        "generatedAt": today.isoformat(),
        "warnings": warnings,
    }


def validate_letter(
    *,
    letter_text: str,
    template_code: str,
    target_entity: str,
    round_number: int = 1,
    items: list[dict[str, Any]] | None = None,
    docs: list[dict[str, Any]] | None = None,
    prior_responses: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return validate_dispute_quality(
        letter_text=letter_text,
        template_code=template_code,
        target_entity=target_entity,
        round_number=round_number,
        items=[normalize_item(i) for i in (items or [])],
        docs=docs or [],
        prior_responses=[normalize_response(r) for r in (prior_responses or [])],
    )
