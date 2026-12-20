"""CRM3 dispute engine package."""

from .engine import (
    ALL_CODES,
    LEGAL_PROVISIONS,
    TEMPLATES,
    build_dispute_plan,
    is_original_creditor_bank,
    is_positive_good_standing_account,
    normalize_item,
    normalize_response,
    normalize_template,
    select_best_pro_template,
    target_entities_for,
    validate_dispute_quality,
    validate_letter,
)
from .letter_facts import BUREAU_INFO, build_precision_letter_fields
from .process import dispute_process_state

__all__ = [
    "ALL_CODES",
    "BUREAU_INFO",
    "LEGAL_PROVISIONS",
    "TEMPLATES",
    "build_dispute_plan",
    "build_precision_letter_fields",
    "dispute_process_state",
    "is_original_creditor_bank",
    "is_positive_good_standing_account",
    "normalize_item",
    "normalize_response",
    "normalize_template",
    "select_best_pro_template",
    "target_entities_for",
    "validate_dispute_quality",
    "validate_letter",
]
