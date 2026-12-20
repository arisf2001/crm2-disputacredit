from __future__ import annotations

import unittest

from dispute_engine import (
    TEMPLATES,
    build_dispute_plan,
    build_precision_letter_fields,
    is_positive_good_standing_account,
    select_best_pro_template,
    target_entities_for,
    validate_dispute_quality,
)

ALL_CODES = {t["template_id"] for t in TEMPLATES}
DOCS = [
    {"type": "ID_FRONT", "fileName": "lic.jpeg"},
    {"type": "PROOF_OF_ADDRESS", "fileName": "bill.jpg"},
    {"type": "SSN_CARD", "fileName": "ssn.jpeg"},
]


def base_charge_off(**overrides):
    item = {
        "id": "i1",
        "reportId": "rep1",
        "bureau": "EQUIFAX",
        "creditorName": "JPMCB CARD",
        "creditorAddress": "P.O. Box 15298, Wilmington, DE 19850",
        "accountNumber": "****7590",
        "category": "CHARGE_OFF",
        "statusText": "Closed (01/01/2024) | Payment Status: Collection/Chargeoff | Late: 30d:0 60d:0 90d:0",
        "balance": "$2,450",
        "dateOpened": "11/01/2021",
        "dateClosed": "01/01/2024",
        "dofd": None,
        "dla": "01/01/2024",
        "lastPaymentDate": "12/01/2023",
        "reason": None,
        "instruction": None,
        "isDisputable": True,
        "selected": True,
    }
    item.update(overrides)
    return item


def client(items, **overrides):
    value = {
        "id": "c1",
        "fullName": "Patria Peralta",
        "address": "221 E Court St",
        "city": "Allentown",
        "state": "PA",
        "zip": "18109",
        "ssnLast4": "8754",
        "dob": "1981-11-01",
        "currentRound": 1,
        "documents": DOCS,
        "items": items,
        "responses": [],
    }
    value.update(overrides)
    return value


class LibraryTests(unittest.TestCase):
    def test_library_shape(self):
        self.assertGreaterEqual(len(TEMPLATES), 55)
        ids = [t["template_id"] for t in TEMPLATES]
        self.assertEqual(len(ids), len(set(ids)))
        required_categories = {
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
        }
        for template in TEMPLATES:
            self.assertIn(template["dispute_category"], required_categories)
            self.assertGreaterEqual(template["bodyText"].count("{{CLIENT_NAME}}"), 1)
            self.assertIn("{{DISPUTE_REASON}}", template["bodyText"])

    def test_round_selection(self):
        item = base_charge_off()
        r1 = select_best_pro_template(
            item=item, all_client_items=[item], round_number=1, available_codes=ALL_CODES
        )
        self.assertEqual(r1["code"], "PRO_C07_R1")

        r2v = select_best_pro_template(
            item=item,
            all_client_items=[item],
            round_number=2,
            prior_responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}],
            available_codes=ALL_CODES,
        )
        self.assertEqual(r2v["code"], "PRO_R2_VERIFIED")

        r2p = select_best_pro_template(
            item=item,
            all_client_items=[item],
            round_number=2,
            prior_responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "MODIFIED", "receivedAt": "2026-12-01"}],
            available_codes=ALL_CODES,
        )
        self.assertEqual(r2p["code"], "PRO_R2_PARTIAL")

        r2f = select_best_pro_template(
            item=item,
            all_client_items=[item],
            round_number=2,
            prior_responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "INSUFFICIENT_INFO", "receivedAt": "2026-12-01"}],
            available_codes=ALL_CODES,
        )
        self.assertEqual(r2f["code"], "PRO_R2_FRIVOLOUS")

        r3 = select_best_pro_template(
            item=item, all_client_items=[item], round_number=3, available_codes=ALL_CODES
        )
        self.assertEqual(r3["code"], "PRO_R3_UNRESOLVED")

    def test_target_routing(self):
        item = base_charge_off()
        furn = select_best_pro_template(
            item=item,
            all_client_items=[item],
            round_number=1,
            target_entity="FURNISHER",
            available_codes=ALL_CODES,
        )
        self.assertEqual(furn["code"], "PRO_FURN_DIRECT")

        collection = base_charge_off(
            id="col1",
            bureau="EXPERIAN",
            creditorName="MIDLAND CREDIT MANAGEMENT",
            category="COLLECTION",
            statusText="Collection | Unpaid",
            balance="$1,120",
        )
        dc = select_best_pro_template(
            item=collection,
            all_client_items=[collection],
            round_number=1,
            target_entity="DEBT_COLLECTOR",
            available_codes=ALL_CODES,
        )
        self.assertEqual(dc["code"], "PRO_E07_DC")

        reg = select_best_pro_template(
            item=item,
            all_client_items=[item],
            round_number=3,
            target_entity="REGULATOR",
            available_codes=ALL_CODES,
        )
        self.assertEqual(reg["code"], "PRO_ESCALATION_CFPB")

    def test_positive_account_is_not_disputed(self):
        positive = base_charge_off(
            id="pos1",
            bureau="EXPERIAN",
            creditorName="MOHELA/DOFED",
            category="COLLECTION",
            statusText="Open | Payment Status: Current | Late: 30d:0 60d:0 90d:0",
            balance="$21,126",
            pastDue="$0",
            dateOpened="04/01/2023",
            dla="10/31/2026",
            lastPaymentDate="07/20/2024",
        )
        self.assertTrue(is_positive_good_standing_account(positive))
        result = select_best_pro_template(
            item=positive, all_client_items=[positive], round_number=1, available_codes=ALL_CODES
        )
        self.assertFalse(result["shouldDispute"])
        self.assertTrue(result.get("skipReason"))


class LetterFactsTests(unittest.TestCase):
    def test_cross_bureau_discrepancy_filters_day_01(self):
        base = base_charge_off()
        sibling = base_charge_off(
            id="i2",
            bureau="TRANSUNION",
            statusText="Closed (03/06/2024) | Payment Status: Collection/Chargeoff | Late: 30d:0 60d:0 90d:0",
            dateOpened="11/06/2021",
            dla="03/06/2024",
        )
        fields = build_precision_letter_fields(
            template_code="PRO_C07_R1",
            bureau="EQUIFAX",
            group_items=[base],
            all_client_items=[base, sibling],
            client_name="Patria Peralta",
            client_address="221 E Court St, Allentown, PA 18109",
            client_ssn4="8754",
            client_dob="1981-11-01",
            today_str="December 19, 2026",
            docs=DOCS,
        )
        self.assertIn("- Furnisher:", fields["ACCOUNTS_LIST"])
        self.assertIn("I. DISPUTE OF", fields["DISPUTE_REASON"])
        self.assertIn("APPLICABLE FEDERAL LAW", fields["DISPUTE_REASON"])
        self.assertIn("SPECIFIC REQUESTED ACTION", fields["DISPUTE_REASON"])
        self.assertIn("03/06/2024", fields["DISPUTE_REASON"])
        self.assertNotIn("11/06/2021", fields["DISPUTE_REASON"])

    def test_quality_blocks_phantom_attachments(self):
        qc = validate_dispute_quality(
            letter_text="Enclosed please find my government ID and utility bill.",
            template_code="PRO_C07_R1",
            target_entity="CRA",
            round_number=1,
            items=[base_charge_off()],
            docs=[],
        )
        self.assertFalse(qc["passed"])
        self.assertIn("NO_PHANTOM_ATTACHMENTS", [v["rule"] for v in qc["violations"]])
        self.assertTrue(qc["missingInfo"])

    def test_quality_section_9_controls(self):
        fraud = validate_dispute_quality(
            letter_text="I am a victim of identity theft under 15 U.S.C. §1681c-2.",
            template_code="PRO_A02_R1",
            target_entity="CRA",
            round_number=1,
            items=[base_charge_off()],
            docs=[{"type": "ID_FRONT", "fileName": "lic.jpeg"}],
        )
        self.assertIn("NO_FRAUD_WITHOUT_EVIDENCE", [v["rule"] for v in fraud["violations"]])

        payment = validate_dispute_quality(
            letter_text="A payment was made on this account and not credited.",
            template_code="PRO_B02_R1",
            target_entity="CRA",
            round_number=1,
            items=[base_charge_off()],
            docs=[{"type": "ID_FRONT", "fileName": "lic.jpeg"}],
        )
        self.assertIn("NO_PAYMENT_CLAIM_WITHOUT_PROOF", [v["rule"] for v in payment["violations"]])

        wrong_law = validate_dispute_quality(
            letter_text="Validate this debt under FDCPA §809 (15 U.S.C. §1692g) and produce the original signed contract is required by federal law.",
            template_code="PRO_E01_R1",
            target_entity="CRA",
            round_number=1,
            items=[base_charge_off()],
            docs=[{"type": "ID_FRONT", "fileName": "lic.jpeg"}],
        )
        rules = [v["rule"] for v in wrong_law["violations"]]
        self.assertIn("WRONG_LAW_FOR_RECIPIENT", rules)
        self.assertIn("NO_FALSE_CONTRACT_REQUIREMENT", rules)

        dates = validate_dispute_quality(
            letter_text="Date of Last Activity is the Last Reported date, and Last Verified equals payment activity.",
            template_code="PRO_D03_R1",
            target_entity="CRA",
            round_number=1,
            items=[base_charge_off()],
            docs=[{"type": "ID_FRONT", "fileName": "lic.jpeg"}],
        )
        rules = [v["rule"] for v in dates["violations"]]
        self.assertIn("NO_CONFUSE_DLA_LAST_REPORTED", rules)
        self.assertIn("NO_CONFUSE_LAST_VERIFIED", rules)


class EnginePlanTests(unittest.TestCase):
    def test_round_one_cra_plan(self):
        plan = build_dispute_plan(client=client([base_charge_off()]))
        self.assertEqual(len(plan["letters"]), 1)
        letter = plan["letters"][0]
        self.assertEqual(letter["targetEntity"], "CRA")
        self.assertEqual(letter["templateCode"], "PRO_C07_R1")
        self.assertFalse(letter["blocked"])
        self.assertIn("Consumer Credit Report excerpts", letter["bodyText"])
        self.assertNotIn("Three-Bureau", letter["bodyText"])

    def test_three_bureaus_use_three_bureau_evidence_wording(self):
        items = [
            base_charge_off(id="i1", bureau="EQUIFAX"),
            base_charge_off(id="i2", bureau="EXPERIAN", creditorName="OTHER BANK"),
            base_charge_off(id="i3", bureau="TRANSUNION", creditorName="THIRD BANK"),
        ]
        plan = build_dispute_plan(client=client(items))
        self.assertGreater(len(plan["letters"]), 0)
        self.assertIn("Three-Bureau Consumer Credit Report excerpts", plan["letters"][0]["bodyText"])

    def test_invalid_bureau_is_skipped(self):
        plan = build_dispute_plan(client=client([base_charge_off(bureau="UNKNOWN")]))
        self.assertEqual(plan["letters"], [])
        self.assertEqual(len(plan["skipped"]), 1)
        self.assertIn("buró válido", plan["skipped"][0]["reason"])

    def test_direct_letter_without_address_is_blocked(self):
        plan = build_dispute_plan(
            client=client(
                [base_charge_off(creditorAddress=None)],
                currentRound=2,
                responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}],
            )
        )
        furnisher = next(l for l in plan["letters"] if l["targetEntity"] == "FURNISHER")
        self.assertTrue(furnisher["blocked"])
        self.assertIn(
            "MISSING_RECIPIENT_ADDRESS",
            [v["rule"] for v in furnisher["quality"]["violations"]],
        )

    def test_direct_letters_do_not_mix_bureaus(self):
        plan = build_dispute_plan(
            client=client(
                [
                    base_charge_off(id="i1", bureau="EQUIFAX"),
                    base_charge_off(id="i2", bureau="EXPERIAN", accountNumber="****2222"),
                ],
                currentRound=2,
                responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}],
            )
        )
        furnishers = [l for l in plan["letters"] if l["targetEntity"] == "FURNISHER"]
        self.assertEqual(len(furnishers), 2)
        self.assertEqual({l["bureau"] for l in furnishers}, {"EQUIFAX", "EXPERIAN"})
        self.assertTrue(all(len(l["itemIds"]) == 1 for l in furnishers))

    def test_regulator_letters_are_split_by_bureau(self):
        plan = build_dispute_plan(
            client=client(
                [
                    base_charge_off(id="i1", bureau="EQUIFAX"),
                    base_charge_off(id="i2", bureau="EXPERIAN", accountNumber="****2222"),
                ],
                currentRound=3,
                responses=[{"round": 2, "bureau": "EQUIFAX", "outcome": "NO_CHANGE", "receivedAt": "2026-12-01"}],
            )
        )
        regulators = [l for l in plan["letters"] if l["targetEntity"] == "REGULATOR"]
        self.assertEqual(len(regulators), 2)
        self.assertEqual(
            sorted(item_id for l in regulators for item_id in l["itemIds"]),
            ["i1", "i2"],
        )
        self.assertTrue(all(len(l["itemIds"]) == 1 for l in regulators))

    def test_template_target_mismatch_is_skipped(self):
        limited = [t for t in TEMPLATES if t["template_id"] == "PRO_R3_UNRESOLVED"]
        plan = build_dispute_plan(
            client=client(
                [base_charge_off()],
                currentRound=2,
                responses=[
                    {"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}
                ],
            ),
            templates=limited,
        )
        self.assertFalse(any(l["targetEntity"] == "FURNISHER" for l in plan["letters"]))
        self.assertTrue(any("no corresponde al destinatario" in w for w in plan["warnings"]))

    def test_round_two_adds_furnisher(self):
        plan = build_dispute_plan(
            client=client(
                [base_charge_off()],
                currentRound=2,
                responses=[{"round": 1, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}],
            )
        )
        targets = {l["targetEntity"]: l for l in plan["letters"]}
        self.assertEqual(targets["CRA"]["templateCode"], "PRO_R2_VERIFIED")
        self.assertEqual(targets["FURNISHER"]["templateCode"], "PRO_FURN_DIRECT")
        self.assertIn("FCRA § 623(a)(8)", targets["FURNISHER"]["bodyText"])
        self.assertIn(
            "conduct an investigation of the following disputed fields",
            targets["FURNISHER"]["bodyText"],
        )

    def test_collection_adds_debt_collector(self):
        collection = base_charge_off(
            id="col1",
            bureau="EXPERIAN",
            creditorName="MIDLAND CREDIT MANAGEMENT",
            category="COLLECTION",
            statusText="Collection | Unpaid",
            balance="$1,120",
            dateOpened="05/01/2024",
            dla="05/01/2024",
        )
        plan = build_dispute_plan(client=client([collection], currentRound=2))
        targets = {l["targetEntity"]: l for l in plan["letters"]}
        self.assertEqual(targets["DEBT_COLLECTOR"]["templateCode"], "PRO_E07_DC")
        self.assertIn("FDCPA § 809(b)", targets["DEBT_COLLECTOR"]["bodyText"])
        self.assertIn(
            "provide verification of the following disputed fields",
            targets["DEBT_COLLECTOR"]["bodyText"],
        )

    def test_round_four_keeps_cra_baseline(self):
        plan = build_dispute_plan(
            client=client(
                [base_charge_off()],
                currentRound=4,
                responses=[{"round": 3, "bureau": "EQUIFAX", "outcome": "NO_CHANGE", "receivedAt": "2026-12-01"}],
            )
        )
        targets = {l["targetEntity"] for l in plan["letters"]}
        self.assertIn("CRA", targets)
        self.assertIn("REGULATOR", targets)

    def test_round_three_adds_regulator(self):
        plan = build_dispute_plan(
            client=client(
                [base_charge_off()],
                currentRound=3,
                responses=[{"round": 2, "bureau": "EQUIFAX", "outcome": "NO_CHANGE", "receivedAt": "2026-12-01"}],
            )
        )
        targets = {l["targetEntity"]: l for l in plan["letters"]}
        self.assertEqual(targets["CRA"]["templateCode"], "PRO_R3_UNRESOLVED")
        self.assertEqual(targets["REGULATOR"]["templateCode"], "PRO_ESCALATION_CFPB")

    def test_positive_account_skipped(self):
        positive = base_charge_off(
            id="pos1",
            bureau="EXPERIAN",
            creditorName="MOHELA/DOFED",
            category="COLLECTION",
            statusText="Open | Payment Status: Current | Late: 30d:0 60d:0 90d:0",
            balance="$21,126",
            pastDue="$0",
        )
        plan = build_dispute_plan(client=client([positive]))
        self.assertEqual(plan["letters"], [])
        self.assertEqual(plan["stats"]["skipped"], 1)

    def test_grouping_by_bureau(self):
        a = base_charge_off(id="a1")
        b = base_charge_off(id="b1", creditorName="CHASE BANK", accountNumber="****1111")
        plan = build_dispute_plan(client=client([a, b]))
        cra = [l for l in plan["letters"] if l["targetEntity"] == "CRA"]
        self.assertEqual(len(cra), 1)
        self.assertEqual(len(cra[0]["itemIds"]), 2)

    def test_grouping_by_account(self):
        a = base_charge_off(id="a1")
        b = base_charge_off(id="b1", creditorName="CHASE BANK", accountNumber="****1111")
        plan = build_dispute_plan(
            client=client([a, b]), options={"groupingMode": "BY_ACCOUNT"}
        )
        self.assertEqual(len([l for l in plan["letters"] if l["targetEntity"] == "CRA"]), 2)

    def test_target_entities_regulator_gate(self):
        item = base_charge_off()
        self.assertNotIn("REGULATOR", target_entities_for(item, 3, {}, []))
        self.assertNotIn(
            "REGULATOR",
            target_entities_for(
                item,
                3,
                {},
                [{"round": 2, "bureau": "EQUIFAX", "outcome": "DELETED", "receivedAt": "2026-12-01"}],
            ),
        )
        self.assertIn(
            "REGULATOR",
            target_entities_for(
                item,
                3,
                {},
                [{"round": 2, "bureau": "EQUIFAX", "outcome": "VERIFIED", "receivedAt": "2026-12-01"}],
            ),
        )

    def test_snake_case_input_matches_crm3_rows(self):
        item = {
            "id": "i1",
            "bureau": "EQUIFAX",
            "creditor_name": "JPMCB CARD",
            "creditor_address": "P.O. Box 15298",
            "account_number": "****7590",
            "category": "CHARGE_OFF",
            "status_text": "Closed (01/01/2024) | Payment Status: Collection/Chargeoff",
            "balance": "$2,450",
            "date_opened": "11/01/2021",
            "dla": "01/01/2024",
            "last_payment_date": "12/01/2023",
        }
        plan = build_dispute_plan(
            client={
                "id": "c1",
                "full_name": "Patria Peralta",
                "current_round": 1,
                "documents": DOCS,
                "items": [item],
            }
        )
        self.assertEqual(len(plan["letters"]), 1)
        self.assertEqual(plan["letters"][0]["templateCode"], "PRO_C07_R1")
        self.assertIn("Patria Peralta".upper(), plan["letters"][0]["bodyText"])

        snake_templates = [
            {
                "template_id": t["template_id"],
                "template_name": t["template_name"],
                "dispute_category": t["dispute_category"],
                "dispute_subcategory": t["dispute_subcategory"],
                "target_entity": t["target_entity"],
                "dispute_round": t["dispute_round"],
                "body_text": t["bodyText"],
            }
            for t in TEMPLATES
        ]
        plan_with_snake_templates = build_dispute_plan(
            client={
                "id": "c1",
                "full_name": "Patria Peralta",
                "current_round": 1,
                "documents": DOCS,
                "items": [item],
            },
            templates=snake_templates,
        )
        self.assertEqual(plan_with_snake_templates["letters"][0]["templateCode"], "PRO_C07_R1")


if __name__ == "__main__":
    unittest.main()
