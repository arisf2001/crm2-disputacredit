import unittest

from dispute_engine.process import dispute_process_state


class DisputeProcessStateTests(unittest.TestCase):
    def test_no_report_asks_to_add_one(self):
        state = dispute_process_state({"reports": [], "items": []})
        self.assertEqual(state["stage"], "ADD_REPORT")
        self.assertEqual(state["nextAction"], "add_report")
        self.assertFalse(state["hasReport"])

    def test_loaded_report_asks_for_analysis(self):
        state = dispute_process_state({"reports": [{"id": "r1", "status": "LOADED"}], "items": []})
        self.assertEqual(state["stage"], "ANALYZE_REPORT")
        self.assertEqual(state["nextAction"], "analyze_report")
        self.assertEqual(state["reportId"], "r1")

    def test_analyzing_report_waits(self):
        state = dispute_process_state({"reports": [{"id": "r1", "status": "ANALYZING"}]})
        self.assertEqual(state["stage"], "ANALYZING")
        self.assertEqual(state["nextAction"], "wait")

    def test_analyzed_without_disputable_items_reviews_items(self):
        state = dispute_process_state(
            {
                "reports": [{"id": "r1", "status": "ANALYZED"}],
                "items": [{"id": "i1", "isDisputable": False}],
            }
        )
        self.assertEqual(state["stage"], "NO_DISPUTABLE_ITEMS")
        self.assertEqual(state["nextAction"], "review_items")
        self.assertEqual(state["disputableItems"], 0)

    def test_analyzed_with_disputable_items_is_ready(self):
        state = dispute_process_state(
            {
                "reports": [{"id": "r1", "status": "ANALYZED"}],
                "items": [{"id": "i1"}, {"id": "i2", "selected": False}],
            }
        )
        self.assertEqual(state["stage"], "READY_FOR_LETTERS")
        self.assertEqual(state["nextAction"], "generate_letters")
        self.assertEqual(state["disputableItems"], 1)

    def test_analyzed_report_wins_over_older_failed_report(self):
        state = dispute_process_state(
            {
                "reports": [
                    {"id": "new", "status": "FAILED"},
                    {"id": "old", "status": "ANALYZED"},
                ],
                "items": [{"id": "i1"}],
            }
        )
        self.assertEqual(state["stage"], "READY_FOR_LETTERS")
        self.assertEqual(state["reportId"], "old")
        self.assertEqual(state["analyzedReports"], 1)


if __name__ == "__main__":
    unittest.main()
