"""
Sub-Agent 5: Retirement & ESG Compliance Agent (Tác tử Bù đắp & Tiêu hủy Tín chỉ)
Chịu trách nhiệm:
1. Ghi nhận yêu cầu tiêu hủy (Retire/Burn) tín chỉ carbon từ doanh nghiệp & sự kiện
   on-chain `CarbonCreditsRetired` trên CarbonCredit1155.sol.
2. Sinh chứng chỉ bù đắp lượng phát thải (ESG Carbon Offset Certificate) bất biến có liên kết PolygonScan.
3. Tạo bản vá metadata (`status` + `retirement_details`) tuân thủ docs/METADATA_SCHEMA.json.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from typing import Any, Dict, List, Optional

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

EXPLORER_TX_PREFIX: Dict[int, str] = {
    80002: "https://amoy.polygonscan.com/tx/",
    11155111: "https://sepolia.etherscan.io/tx/",
}


class RetirementComplianceAgent:
    """Tác tử chuẩn hóa chứng chỉ tiêu hủy ESG và đồng bộ sự kiện CarbonCreditsRetired."""

    def __init__(self) -> None:
        self.retired_records: List[Dict[str, Any]] = []

    @staticmethod
    def compute_certificate_hash(cert_payload: Dict[str, Any]) -> str:
        clone = {k: v for k, v in cert_payload.items() if k != "certificate_hash"}
        canonical = json.dumps(clone, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
        return "0x" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def process_retirement(
        self,
        company_name: str,
        wallet_address: str,
        token_id: int,
        amount: int,
        reason: str,
        tx_hash: Optional[str] = None,
        block_number: Optional[int] = None,
        chain_id: int = 80002,
        timestamp: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Xử lý yêu cầu tiêu hủy tín chỉ và tạo chứng chỉ bù đắp ESG."""
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
            raise ValueError("Số lượng tín chỉ cần hủy phải là số nguyên dương")
        if not reason or not reason.strip():
            raise ValueError("Lý do tiêu hủy tín chỉ không được để trống")

        ts = int(timestamp if timestamp is not None else time.time())
        cert_data: Dict[str, Any] = {
            "certificate_id": f"ESG-CERT-{ts}-{token_id}",
            "beneficiary_company": company_name.strip(),
            "wallet_address": wallet_address,
            "token_id": int(token_id),
            "retired_amount_tCO2e": int(amount),
            "retirement_reason": reason.strip(),
            "timestamp": ts,
            "chain_id": int(chain_id),
            "status": "PERMANENTLY_RETIRED",
        }
        if tx_hash:
            cert_data["tx_hash"] = tx_hash
            prefix = EXPLORER_TX_PREFIX.get(int(chain_id))
            if prefix:
                cert_data["explorer_url"] = f"{prefix}{tx_hash}"
        if block_number is not None:
            cert_data["block_number"] = int(block_number)

        cert_data["certificate_hash"] = self.compute_certificate_hash(cert_data)
        self.retired_records.append(cert_data)
        return cert_data

    def from_retired_event(
        self,
        token_id: int,
        beneficiary: str,
        operator: str,
        amount: int,
        reason: str,
        tx_hash: str,
        company_name: Optional[str] = None,
        block_number: Optional[int] = None,
        chain_id: int = 80002,
        timestamp: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Chuyển sự kiện on-chain `CarbonCreditsRetired` thành chứng chỉ ESG chuẩn hóa."""
        display_name = company_name or f"Beneficiary {beneficiary}"
        cert = self.process_retirement(
            company_name=display_name,
            wallet_address=beneficiary,
            token_id=token_id,
            amount=amount,
            reason=reason,
            tx_hash=tx_hash,
            block_number=block_number,
            chain_id=chain_id,
            timestamp=timestamp,
        )
        cert["operator_address"] = operator
        cert["certificate_hash"] = self.compute_certificate_hash(cert)
        return cert

    @staticmethod
    def build_metadata_retirement_patch(
        cert_data: Dict[str, Any],
        total_issued_tCO2e: int,
        cumulative_retired_tCO2e: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Tạo bản vá trường `status` và `retirement_details` tương thích docs/METADATA_SCHEMA.json.
        """
        retired_total = (
            int(cumulative_retired_tCO2e)
            if cumulative_retired_tCO2e is not None
            else int(cert_data["retired_amount_tCO2e"])
        )
        if retired_total <= 0 or retired_total > total_issued_tCO2e:
            raise ValueError("Tổng lượng tiêu hủy phải nằm trong (0, total_issued_tCO2e]")

        status = "FULLY_RETIRED" if retired_total == total_issued_tCO2e else "PARTIALLY_RETIRED"
        return {
            "status": status,
            "retirement_details": {
                "retired_amount_tCO2e": retired_total,
                "beneficiary_company": cert_data["beneficiary_company"],
                "retirement_reason": cert_data["retirement_reason"],
                "retirement_timestamp": int(cert_data["timestamp"]),
                "certificate_hash": cert_data["certificate_hash"],
            },
        }


if __name__ == "__main__":
    agent = RetirementComplianceAgent()
    cert = agent.process_retirement(
        company_name="Tập đoàn Điện lực Việt Nam - EVN",
        wallet_address="0x89205A3A3b2A69De6Dbf7f01ED13B2108B2c43e7",
        token_id=101,
        amount=250,
        reason="Bù đắp phát thải Scope 1 - Quý 4/2026",
        tx_hash="0x007c6400000000000000000000000000000000000000000000000000004e128e",
        chain_id=80002,
    )

    print("--- CHỨNG NHẬN BÙ ĐẮP CARBON ESG (RETIREMENT AGENT V2) ---")
    print(f"Mã chứng chỉ: {cert['certificate_id']}")
    print(f"Doanh nghiệp hưởng thụ: {cert['beneficiary_company']}")
    print(f"Khối lượng CO2 đã bù đắp vĩnh viễn: {cert['retired_amount_tCO2e']} tCO2e")
    print(f"Explorer: {cert.get('explorer_url', 'N/A')}")
    print(f"Mã Hash chứng thực: {cert['certificate_hash']}")
