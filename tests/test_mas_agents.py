import copy
import unittest

from scripts.validate_metadata import SCHEMA_PATH, load_json, validate_metadata
from system_agents.mrv_agent.mrv_agent import MRVVerificationAgent
from system_agents.oracle_agent.oracle_agent import CarbonOracleAgent, MICRO_USDC_SCALE
from system_agents.retirement_agent.retirement_agent import RetirementComplianceAgent


class MASAgentsTests(unittest.TestCase):
    def setUp(self):
        self.schema = load_json(SCHEMA_PATH)

    def test_mrv_verra_output_passes_metadata_schema(self):
        agent = MRVVerificationAgent()
        res = agent.verify_and_package_project(
            {
                "project_id": "VN-FOR-2026-001",
                "project_name": "Dự án Trồng Rừng Phòng Hộ Tây Bắc",
                "standard": "Verra VCS + CCB",
                "project_type": "FORESTRY_AFOLU",
                "vintage_year": 2026,
                "co2_reduction_tCO2e": 5000,
                "developer_address": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
                "region": "Sơn La",
                "permanence_risk_buffer": 15,
                "verified_at": 1794268800,
            }
        )
        self.assertTrue(res["is_valid"])
        self.assertEqual(res["ipfs_mode"], "simulated")
        self.assertEqual(res["buffer_bps"], 1500)
        self.assertEqual(res["buffer_amount"], 750)
        self.assertEqual(res["circulating_amount"], 4250)
        self.assertRegex(res["metadata_hash"], r"^0x[a-f0-9]{64}$")
        self.assertEqual(validate_metadata(res["metadata"]), [])

    def test_mrv_gold_standard_requires_sdg_and_rejects_invalid_buffer(self):
        agent = MRVVerificationAgent()
        base = {
            "project_id": "GS-9012",
            "project_name": "Bếp Sạch Mekong",
            "standard": "Gold Standard VER",
            "project_type": "COOKSTOVE",
            "vintage_year": 2026,
            "co2_reduction_tCO2e": 1000,
            "developer_address": "0x89205A3A3b2A69De6Dbf7f01ED13B2108B2c43e7",
            "region": "Cần Thơ",
        }
        with self.assertRaises(ValueError):
            agent.verify_and_package_project(base)

        with_sdg = {
            **base,
            "sdg_contributions": [{"sdg_number": 13, "sdg_name": "Climate Action"}],
            "permanence_risk_buffer": 20,
        }
        res = agent.verify_and_package_project(with_sdg)
        self.assertEqual(validate_metadata(res["metadata"]), [])

        bad_buffer = {**with_sdg, "permanence_risk_buffer": 25}
        with self.assertRaises(ValueError):
            agent.verify_and_package_project(bad_buffer)

    def test_oracle_micro_usdc_corridor_and_bounds(self):
        oracle = CarbonOracleAgent(allowed_deviation_pct=0.20)
        corridor = oracle.get_price_corridor_micro(token_id=101)
        self.assertEqual(corridor["project_type"], "FORESTRY_AFOLU")
        self.assertEqual(corridor["reference_micro_usdc"], 14_500_000)
        self.assertEqual(corridor["floor_micro_usdc"], 11_600_000)
        self.assertEqual(corridor["ceiling_micro_usdc"], 17_400_000)

        ok = oracle.inspect_order_price_micro(14 * MICRO_USDC_SCALE, token_id=101)
        self.assertTrue(ok["valid"])
        self.assertIsNone(ok["error_code"])

        too_low = oracle.inspect_order_price_micro(11_599_999, token_id=101)
        self.assertFalse(too_low["valid"])
        self.assertEqual(too_low["error_code"], "PRICE_OUT_OF_BOUNDS")

        too_high = oracle.inspect_order_price_micro(17_400_001, token_id=101)
        self.assertFalse(too_high["valid"])
        self.assertEqual(too_high["error_code"], "PRICE_OUT_OF_BOUNDS")

    def test_retirement_certificate_and_schema_patch(self):
        agent = RetirementComplianceAgent()
        cert = agent.from_retired_event(
            token_id=101,
            beneficiary="0x89205A3A3b2A69De6Dbf7f01ED13B2108B2c43e7",
            operator="0x89205A3A3b2A69De6Dbf7f01ED13B2108B2c43e7",
            amount=500,
            reason="Bù đắp phát thải Q4/2026",
            tx_hash="0x" + "ab" * 32,
            company_name="EVN",
            block_number=53085580,
            timestamp=1794268800,
        )
        self.assertRegex(cert["certificate_hash"], r"^0x[a-f0-9]{64}$")
        self.assertTrue(cert["explorer_url"].startswith("https://amoy.polygonscan.com/tx/0x"))

        sample = copy.deepcopy(self.schema["$defs"]["example_verra_vcs"]["const"])
        patch = agent.build_metadata_retirement_patch(cert, total_issued_tCO2e=5000)
        sample["properties"].update(patch)
        self.assertEqual(sample["properties"]["status"], "PARTIALLY_RETIRED")
        self.assertEqual(validate_metadata(sample), [])


if __name__ == "__main__":
    unittest.main()
