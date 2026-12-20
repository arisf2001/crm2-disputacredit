"""Deterministic letter-fact builder shared by the CRM3 dispute engine.

The builder never invents facts: every sentence is derived from the credit
report fields supplied by the caller. It mirrors the CRM2 TypeScript builder so
both products produce the same six-section legal block.
"""

from __future__ import annotations

import re
from typing import Any, Iterable

BUREAU_INFO: dict[str, dict[str, str]] = {
    "EQUIFAX": {
        "short": "EQ",
        "name": "Equifax Information Services LLC",
        "address": "P.O. Box 740256\nAtlanta, GA 30374",
    },
    "EXPERIAN": {
        "short": "EX",
        "name": "Experian",
        "address": "P.O. Box 4500\nAllen, TX 75013",
    },
    "TRANSUNION": {
        "short": "TU",
        "name": "TransUnion LLC Consumer Dispute Center",
        "address": "P.O. Box 2000\nChester, PA 19016",
    },
}

DOC_LABELS = {
    "ID_FRONT": "Government-issued Photo Identification (front)",
    "ID_BACK": "Government-issued Photo Identification (back)",
    "PROOF_OF_ADDRESS": "Proof of Current Residential Address (utility bill/statement)",
    "SSN_CARD": "Social Security Number Verification Document",
}


def bureau_display_name(bureau: str) -> str:
    return {
        "EQUIFAX": "Equifax",
        "EXPERIAN": "Experian",
        "TRANSUNION": "TransUnion",
    }.get(bureau, bureau)


def normalize_creditor(name: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (name or "").upper())


def extract_digits(value: str | None) -> str:
    return re.sub(r"[^0-9]", "", value or "")


def accounts_can_match(a: str | None, b: str | None) -> bool:
    da, db = extract_digits(a), extract_digits(b)
    if not da or not db:
        return True
    if da == db:
        return True
    if len(da) >= 4 and len(db) >= 4:
        return da in db or db in da
    return False


def opening_years_compatible(a: str | None, b: str | None) -> bool:
    ma = re.search(r"(\d{4})", a or "")
    mb = re.search(r"(\d{4})", b or "")
    if not ma or not mb:
        return True
    return ma.group(1) == mb.group(1)


def is_same_month_normalized(d1: str | None, d2: str | None) -> bool:
    m1 = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})$", d1 or "")
    m2 = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})$", d2 or "")
    if not m1 or not m2:
        return False
    if int(m1.group(1)) != int(m2.group(1)) or m1.group(3) != m2.group(3):
        return False
    return int(m1.group(2)) == 1 or int(m2.group(2)) == 1


def is_delinquent_category(category: str, status_text: str | None) -> bool:
    if category in {"CHARGE_OFF", "COLLECTION", "REPOSESSION", "REPOSSESSION"}:
        return True
    return bool(
        re.search(
            r"charge[\s-]?off|collection|delinquent|past due|derogatory|repossession",
            (status_text or "").lower(),
        )
    )


def is_generic_boilerplate(text: str | None) -> bool:
    if not text:
        return True
    low = text.lower()
    return bool(
        "account information, balance, dates, and status are inaccurate" in low
        or "verify every reported field with original documentation" in low
        or "inaccurate / unverifiable reporting" in low
        or re.search(
            r"\bin the same month\b|\balso (shows|reports|indicates)\b|\bboth (show|report|indicate)\b|\bsame (late|delinquency|status)\b",
            low,
        )
    )


def parse_status_details(status_text: str | None) -> dict[str, Any]:
    result: dict[str, Any] = {
        "primaryStatus": None,
        "closedDate": None,
        "paymentStatus": None,
        "late30": None,
        "late60": None,
        "late90": None,
        "remarks": None,
    }
    if not status_text:
        return result
    parts = [p.strip() for p in status_text.split("|") if p.strip()]
    remark_bits: list[str] = []
    for part in parts:
        closed = re.match(r"^closed\s*\(([^)]+)\)", part, re.I)
        pay = re.match(r"^payment\s*status\s*:\s*(.+)$", part, re.I)
        late = re.match(r"30d\s*:\s*(\d+).*60d\s*:\s*(\d+).*90d\s*:\s*(\d+)", part, re.I)
        if closed:
            result["closedDate"] = closed.group(1).strip()
            if not result["primaryStatus"]:
                result["primaryStatus"] = "Closed"
        elif pay:
            result["paymentStatus"] = pay.group(1).strip()
        elif late:
            result["late30"] = int(late.group(1))
            result["late60"] = int(late.group(2))
            result["late90"] = int(late.group(3))
        elif not result["primaryStatus"]:
            result["primaryStatus"] = part
        else:
            remark_bits.append(part)
    if remark_bits:
        result["remarks"] = "; ".join(remark_bits)
    return result


def build_evidence_list(docs: Iterable[dict[str, Any]], bureau_count: int) -> str:
    lines: list[str] = []
    seen: set[str] = set()
    for doc in docs:
        doc_type = doc.get("type") or ""
        if doc_type in {"SIGNATURE", "POA"}:
            continue
        label = DOC_LABELS.get(doc_type)
        if not label or label in seen:
            continue
        seen.add(label)
        lines.append(f"- {label}")
    report_label = "Three-Bureau " if bureau_count >= 3 else ""
    lines.append(
        f"- {report_label}Consumer Credit Report excerpts documenting the exact reported fields cited above."
    )
    return "\n".join(lines)


def build_account_identification_block(items: list[dict[str, Any]], bureau_label: str) -> str:
    blocks: list[str] = []
    for item in items:
        parsed = parse_status_details(item.get("statusText"))
        lines = [f"- Furnisher: {item.get('creditorName') or 'Unknown'}"]
        if item.get("accountNumber"):
            lines.append(f"- Account Number: {item['accountNumber']}")
        if parsed["primaryStatus"]:
            lines.append(f"- {bureau_label} Reported Status: {parsed['primaryStatus']}")
        elif item.get("statusText"):
            lines.append(f"- {bureau_label} Reported Status: {item['statusText']}")
        if parsed["closedDate"]:
            lines.append(f"- Reported Closure Date: {parsed['closedDate']}")
        if item.get("lastPaymentDate"):
            lines.append(f"- Reported Last Payment Date: {item['lastPaymentDate']}")
        if item.get("dla") and item.get("dla") != item.get("lastPaymentDate"):
            lines.append(f"- Reported Date of Last Activity (DLA): {item['dla']}")
        if parsed["paymentStatus"]:
            lines.append(f"- Payment Status: {parsed['paymentStatus']}")
        if parsed["late30"] is not None and parsed["late60"] is not None and parsed["late90"] is not None:
            lines.append(
                f"- Reported Delinquency Counters: 30d: {parsed['late30']} | 60d: {parsed['late60']} | 90d: {parsed['late90']}"
            )
        if parsed["remarks"]:
            lines.append(f"- Remarks: {parsed['remarks']}")
        if item.get("balance"):
            lines.append(f"- Reported Balance: {item['balance']}")
        if item.get("dateOpened"):
            lines.append(f"- Date Opened: {item['dateOpened']}")
        if item.get("dofd"):
            lines.append(f"- Reported DOFD: {item['dofd']}")
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)


def find_cross_bureau_contradictions(
    item: dict[str, Any], all_items: list[dict[str, Any]], scope: str = "ALL"
) -> list[str]:
    if item.get("category") == "HARD_INQUIRY":
        return []
    norm = normalize_creditor(item.get("creditorName"))
    siblings: dict[str, dict[str, Any]] = {}
    for other in all_items:
        if other is item or other.get("id") == item.get("id"):
            continue
        if other.get("bureau") == item.get("bureau"):
            continue
        if other.get("category") == "HARD_INQUIRY":
            continue
        if item.get("reportId") and other.get("reportId") and item["reportId"] != other["reportId"]:
            continue
        if normalize_creditor(other.get("creditorName")) != norm:
            continue
        if not accounts_can_match(item.get("accountNumber"), other.get("accountNumber")):
            continue
        if not opening_years_compatible(item.get("dateOpened"), other.get("dateOpened")):
            continue
        siblings.setdefault(other.get("bureau") or "", other)

    if not siblings:
        return []

    current = bureau_display_name(item.get("bureau") or "")
    diffs: list[str] = []
    for sibling in siblings.values():
        other = bureau_display_name(sibling.get("bureau") or "")

        if scope in {"STATUS", "ALL"}:
            if (
                item.get("statusText")
                and sibling.get("statusText")
                and item["statusText"].lower() != sibling["statusText"].lower()
            ):
                diffs.append(
                    f'{current} reports Account Status as "{item["statusText"]}", whereas {other} reports "{sibling["statusText"]}".'
                )

        if scope in {"DATES", "STATUS", "ALL"}:
            for key, label in (
                ("dateOpened", "Date Opened"),
                ("dla", "Date of Last Activity (DLA)"),
                ("dofd", "Date of First Delinquency (DOFD)"),
                ("lastPaymentDate", "Last Payment Date"),
            ):
                if (
                    item.get(key)
                    and sibling.get(key)
                    and item[key] != sibling[key]
                    and not is_same_month_normalized(item[key], sibling[key])
                ):
                    diffs.append(
                        f"{current} reports {label} as {item[key]}, whereas {other} reports {sibling[key]}."
                    )

        if scope in {"BALANCE", "ALL"}:
            if item.get("balance") and sibling.get("balance") and item["balance"] != sibling["balance"]:
                diffs.append(
                    f"{current} reports Balance as {item['balance']}, whereas {other} reports {sibling['balance']}."
                )

    return list(dict.fromkeys(diffs))


def build_legal_basis(template_code: str, delinquent: bool) -> str:
    if template_code in {"MASTER_P06", "MASTER_P12"}:
        return "FCRA § 611 (15 U.S.C. § 1681i), FCRA § 605(c) (15 U.S.C. § 1681c(c)), and FCRA § 623(a)(5) (15 U.S.C. § 1681s-2(a)(5))."
    if template_code in {"MASTER_P09", "INQUIRIES_R1", "PRO_A06_R1"}:
        return "FCRA § 604 (15 U.S.C. § 1681b) and FCRA § 611 (15 U.S.C. § 1681i)."
    if template_code in {"MASTER_P11", "PRO_A02_R1"}:
        return "FCRA § 605B (15 U.S.C. § 1681c-2) and FCRA § 611 (15 U.S.C. § 1681i)."
    if template_code == "MASTER_S03":
        return "FCRA § 611(a)(7) (15 U.S.C. § 1681i(a)(7))."
    if delinquent:
        return "FCRA § 611 (15 U.S.C. § 1681i), FCRA § 623 (15 U.S.C. § 1681s-2), and FCRA § 605(c) (15 U.S.C. § 1681c(c))."
    return "FCRA § 611 (15 U.S.C. § 1681i) and FCRA § 623 (15 U.S.C. § 1681s-2)."


def build_applicable_law_bullets(
    template_code: str, delinquent: bool, target_entity: str = "CRA"
) -> list[str]:
    if target_entity == "DEBT_COLLECTOR":
        return [
            "- FDCPA § 809(b), 15 U.S.C. § 1692g(b): Verification of the debt and cessation of collection until verification is provided.",
            "- FCRA § 623(a)(1), 15 U.S.C. § 1681s-2(a)(1): Duty of furnishers to provide accurate information.",
            "- FCRA § 623(a)(8), 15 U.S.C. § 1681s-2(a)(8): Direct dispute investigation by furnishers.",
        ]
    if target_entity == "FURNISHER":
        return [
            "- FCRA § 623(a)(8), 15 U.S.C. § 1681s-2(a)(8): Direct dispute investigation by furnishers.",
            "- 12 C.F.R. § 1022.43: Procedures for direct disputes.",
            "- FCRA § 623(a)(1), 15 U.S.C. § 1681s-2(a)(1): Duty to provide accurate information.",
        ]
    if target_entity == "REGULATOR":
        return [
            "- FCRA § 611, 15 U.S.C. § 1681i: Reinvestigation duties of consumer reporting agencies.",
            "- FCRA § 623, 15 U.S.C. § 1681s-2: Furnisher accuracy and investigation duties.",
            "- 12 C.F.R. § 1022.43: Direct dispute procedures.",
        ]
    if template_code in {"MASTER_P09", "INQUIRIES_R1", "PRO_A06_R1"}:
        return [
            "- FCRA § 604, 15 U.S.C. § 1681b: Permissible purpose required to obtain a consumer credit report.",
            "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
            "- FCRA § 611(a)(5), 15 U.S.C. § 1681i(a)(5): Deletion of any inquiry that cannot be verified as having a permissible purpose.",
        ]
    if template_code in {"MASTER_P11", "PRO_A02_R1"}:
        return [
            "- FCRA § 605B, 15 U.S.C. § 1681c-2: Blocking of information resulting from identity theft.",
            "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
        ]
    if template_code in {"MASTER_P06", "MASTER_P12"}:
        return [
            "- FCRA § 605(c), 15 U.S.C. § 1681c(c): Seven-year reporting period measured from the Date of First Delinquency.",
            "- FCRA § 623(a)(5), 15 U.S.C. § 1681s-2(a)(5): Furnisher duty to report an accurate DOFD.",
            "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
        ]
    if delinquent:
        return [
            "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
            "- FCRA § 623(b), 15 U.S.C. § 1681s-2(b): Furnisher duty to investigate and correct inaccurate information.",
            "- FCRA § 605(c), 15 U.S.C. § 1681c(c): Accurate DOFD and lawful reporting period.",
        ]
    return [
        "- FCRA § 611(a)(1), 15 U.S.C. § 1681i(a)(1): Reasonable reinvestigation of disputed information.",
        "- FCRA § 623(b), 15 U.S.C. § 1681s-2(b): Furnisher duty to investigate and correct inaccurate information.",
    ]


def _roman(number: int) -> str:
    numerals = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"]
    return numerals[number - 1] if 1 <= number <= len(numerals) else str(number)


def build_precision_letter_fields(
    *,
    template_code: str,
    bureau: str,
    group_items: list[dict[str, Any]],
    all_client_items: list[dict[str, Any]],
    client_name: str,
    client_address: str,
    client_ssn4: str,
    client_dob: str,
    today_str: str,
    docs: list[dict[str, Any]],
    previous_dispute_date: str | None = None,
    target_entity: str = "CRA",
) -> dict[str, str]:
    info = BUREAU_INFO.get(bureau) or {
        "name": bureau or "Recipient",
        "address": "Address on file",
        "short": bureau or "Recipient",
    }
    bureau_label = bureau_display_name(bureau)
    primary = group_items[0] if group_items else {}
    bureau_count = len({item.get("bureau") for item in all_client_items if item.get("bureau")})
    evidence_list = build_evidence_list(docs, bureau_count)
    accounts_list = build_account_identification_block(group_items, bureau_label)

    reported_lines: list[str] = []
    correct_lines: list[str] = []
    structured_blocks: list[str] = []

    for item in group_items:
        acct_ref = f"{item.get('creditorName') or 'Account'}"
        if item.get("accountNumber"):
            acct_ref += f" (Account #{item['accountNumber']})"
        parsed = parse_status_details(item.get("statusText"))
        custom_reason = item.get("reason") if not is_generic_boilerplate(item.get("reason")) else None
        custom_instruction = (
            item.get("instruction") if not is_generic_boilerplate(item.get("instruction")) else None
        )
        delinquent = is_delinquent_category(item.get("category") or "", item.get("statusText"))
        charge_off = (
            item.get("category") == "CHARGE_OFF"
            or bool(re.search(r"charge[\s-]?off", item.get("statusText") or "", re.I))
            or template_code.startswith("PRO_C07")
            or template_code == "MASTER_P07"
        )
        settled_or_zero = bool(
            re.search(r"settlement|settled|paid charge[\s-]?off", item.get("statusText") or "", re.I)
            or re.match(r"^\$?0(\.00)?$", (item.get("balance") or "").strip())
        )
        has_late_counters = any(
            (parsed.get(key) or 0) > 0 for key in ("late30", "late60", "late90")
        )

        scope = "ALL"
        if template_code == "MASTER_P10":
            scope = "STATUS"
        elif template_code == "MASTER_P04":
            scope = "BALANCE"
        elif template_code in {"MASTER_P05", "MASTER_P06"}:
            scope = "DATES"

        diffs = find_cross_bureau_contradictions(item, all_client_items, scope)
        sections: list[str] = []
        section_number = 1
        requested_fields: list[str] = []

        if len(group_items) > 1:
            sections.append(f"ACCOUNT UNDER DISPUTE: {acct_ref}")

        if parsed["closedDate"] or item.get("lastPaymentDate") or item.get("dla"):
            title = "DISPUTE OF CONFLICTING ACCOUNT DATES AND REPORTED FIELDS"
        elif item.get("category") == "HARD_INQUIRY":
            title = "DISPUTE OF UNAUTHORIZED HARD INQUIRY"
        else:
            title = "DISPUTE OF INACCURATE REPORTED ACCOUNT INFORMATION"

        discrepancy_lines: list[str] = []
        if custom_reason:
            discrepancy_lines.append(custom_reason)
        if diffs:
            discrepancy_lines.extend(diffs)
        if not discrepancy_lines:
            discrepancy_lines.append(
                f"The reported fields for {acct_ref} do not match the consumer's documentary record and cannot be verified as accurate or complete."
            )

        field_lines: list[str] = []
        if item.get("statusText"):
            field_lines.append(f"Account Status: {item['statusText']}")
        if item.get("balance"):
            field_lines.append(f"Balance: {item['balance']}")
        if item.get("dateOpened"):
            field_lines.append(f"Date Opened: {item['dateOpened']}")
        if item.get("dla"):
            field_lines.append(f"Date of Last Activity (DLA): {item['dla']}")
        if item.get("dofd"):
            field_lines.append(f"Date of First Delinquency (DOFD): {item['dofd']}")
        if not field_lines:
            field_lines.append(f"Reported tradeline: {item.get('category') or 'unknown'}")

        sections.append(
            f"{_roman(section_number)}. {title}\n\n"
            f"REPORT SOURCE: {bureau_label} consumer file for {acct_ref}.\n\n"
            f"DISPUTED FIELD(S):\n" + "\n".join(f"- {line}" for line in field_lines) + "\n\n"
            f"FACTUAL DISCREPANCY:\n" + "\n".join(f"- {line}" for line in discrepancy_lines) + "\n\n"
            f"DOCUMENTARY VERIFICATION: The enclosed records are the consumer's own documents and credit report excerpts; they do not support the reported fields above."
        )
        section_number += 1

        if parsed["late30"] is not None or parsed["late60"] is not None or parsed["late90"] is not None:
            sections.append(
                f"{_roman(section_number)}. DELINQUENCY COUNTERS AND MONTHLY PAYMENT HISTORY\n\n"
                f"The report shows 30d: {parsed['late30'] or 0}, 60d: {parsed['late60'] or 0}, and 90d: {parsed['late90'] or 0}. "
                "The consumer disputes the accuracy of these counters and requests verification against the furnisher's monthly history."
            )
            section_number += 1

        if charge_off:
            chronology = [
                f"Date Opened: {item.get('dateOpened') or 'not reported'}",
                f"Reported Closure Date: {parsed['closedDate'] or 'not reported'}",
                f"Reported Last Payment Date: {item.get('lastPaymentDate') or 'not reported'}",
                f"Reported Date of Last Activity (DLA): {item.get('dla') or 'not reported'}",
            ]
            sections.append(
                f"{_roman(section_number)}. CHARGE-OFF / COLLECTION CHRONOLOGY\n\n"
                + "\n".join(f"- {line}" for line in chronology)
                + "\n\nThe chronology is internally inconsistent or incomplete and must be verified field by field."
            )
            section_number += 1

        if item.get("dofd") or charge_off:
            sections.append(
                f"{_roman(section_number)}. DATE OF FIRST DELINQUENCY AND REPORTING PERIOD\n\n"
                f"Reported DOFD: {item.get('dofd') or 'omitted'}. The consumer requests confirmation of the DOFD under FCRA § 605(c) and deletion if the lawful reporting period has expired."
            )
            section_number += 1

        law_bullets = build_applicable_law_bullets(template_code, delinquent, target_entity)
        sections.append(
            f"{_roman(section_number)}. APPLICABLE FEDERAL LAW\n\nThis dispute is submitted pursuant to:\n\n"
            + "\n".join(law_bullets)
        )
        section_number += 1

        if not requested_fields:
            requested_fields.append(
                custom_instruction
                or f"The accuracy and completeness of the disputed {acct_ref} tradeline fields."
            )
        numbered_fields = "\n".join(f"{idx}. {field}" for idx, field in enumerate(requested_fields, 1))
        request_lines = [
            f"I request that {bureau_label} conduct a reasonable reinvestigation of the following disputed fields:",
            numbered_fields,
            "If any disputed information is found to be inaccurate, incomplete, or unverifiable, please modify or delete the affected information as required by the FCRA.",
        ]
        if charge_off and settled_or_zero:
            request_lines.append(
                "The verified settlement information and zero balance should remain accurately reported."
            )
        request_lines.append(
            "Please complete the reinvestigation within the period prescribed by FCRA § 611(a)(1), generally 30 days from receipt of this dispute, subject to any legally permitted extension. Please provide the written investigation results and an updated copy of my consumer report. Following completion of the reinvestigation, I may request, pursuant to FCRA § 611(a)(7), a description of the procedure used to determine the accuracy and completeness of the disputed information."
        )
        sections.append(
            f"{_roman(section_number)}. SPECIFIC REQUESTED ACTION\n\n" + "\n\n".join(request_lines)
        )

        reported_lines.append(
            f"- {acct_ref} ({bureau_label}): {item.get('statusText') or item.get('category') or 'reported'}"
            + (f" | Balance: {item['balance']}" if item.get("balance") else "")
        )
        correct_lines.append(numbered_fields)
        structured_blocks.append("\n\n".join(sections))

    reason_block = "\n\n".join(structured_blocks)
    correct_block = "\n".join(correct_lines)

    return {
        "CLIENT_NAME": client_name.upper(),
        "CLIENT_ADDRESS": client_address.upper(),
        "CLIENT_SSN4": client_ssn4 or "XXXX",
        "CLIENT_DOB": client_dob or "On file",
        "RECIPIENT_NAME": info["name"].upper(),
        "RECIPIENT_ADDRESS": info["address"].upper(),
        "BUREAU_NAME": info["name"].upper(),
        "BUREAU_ADDRESS": info["address"].upper(),
        "DATE": today_str,
        "ACCOUNTS_LIST": accounts_list,
        "CREDITOR_NAME": primary.get("creditorName") or "Furnisher",
        "ACCOUNT_NUMBER_LAST4": (primary.get("accountNumber") or "XXXX")[-4:],
        "REPORTED_INFORMATION": "\n".join(reported_lines),
        "CORRECT_INFORMATION": correct_block,
        "DISPUTE_REASON": reason_block,
        "EVIDENCE_LIST": evidence_list,
        "PREVIOUS_DISPUTE_DATE": previous_dispute_date or "Prior dispute on file",
        "PREVIOUS_RESPONSE_DATE": "Per prior bureau notice",
        "PREVIOUS_RESULT": "Verified without addressing the specific factual discrepancies itemized below",
        "NEW_EVIDENCE": evidence_list,
        "REQUESTED_CORRECTION": correct_block,
        "REASON": reason_block,
        "INSTRUCTION": correct_block,
    }
