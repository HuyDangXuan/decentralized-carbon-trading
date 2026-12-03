"""
Sub-Agent 3: MRV & Project Verification Agent (Tác tử Giám sát & Xác thực Dự án)
Chịu trách nhiệm:
1. Thẩm định dữ liệu đo đạc, báo cáo, thẩm tra (MRV) của các dự án xanh.
2. Chuẩn hóa siêu dữ liệu (Metadata) tuân thủ 100% docs/METADATA_SCHEMA.json (ERC-1155).
3. Tính toán mã băm toàn vẹn SHA-256 (bytes32 metadataHash) và ghim lên Pinata IPFS
   (hoặc sinh IPFS CID mô phỏng tất định khi chưa cấu hình PINATA_JWT).
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict, Optional

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

STANDARD_CATEGORIES: Dict[str, str] = {
    "Verra VCS": "Verra_VCS",
    "Verra VCS + CCB": "Verra_VCS",
    "Verra VCS + SD VISta": "Verra_VCS",
    "Gold Standard VER": "Gold_Standard",
    "Gold Standard CER": "Gold_Standard",
    "CDM": "CDM",
    "Vietnam VCM": "Vietnam_VCM",
    "Article 6.4": "Article_6_4",
}

ASSET_CLASSES: Dict[str, str] = {
    "FORESTRY_AFOLU": "forestry",
    "RENEWABLE_ENERGY": "renewable_energy",
    "WASTE_MANAGEMENT": "waste_treatment",
    "ENERGY_EFFICIENCY": "energy_efficiency",
    "COOKSTOVE": "cookstove",
    "BLUE_CARBON": "blue_carbon",
    "AGRICULTURE": "agriculture",
    "TRANSPORT": "transport",
    "INDUSTRIAL_GAS": "industrial_gas",
    "OTHER": "other",
}

DEFAULT_METHODOLOGIES: Dict[str, str] = {
    "FORESTRY_AFOLU": "VM0015 - Avoided Unplanned Deforestation",
    "RENEWABLE_ENERGY": "ACM0002 - Grid-connected electricity generation from renewable sources",
    "ENERGY_EFFICIENCY": "AMS-II.D - Energy efficiency and fuel switching measures",
    "COOKSTOVE": "GS-TPDDTEC - Technologies and Practices to Displace Decentralized Thermal Energy Consumption",
}


class MRVVerificationAgent:
    """Tác tử thẩm tra hồ sơ dự án MRV và đóng gói metadata chuẩn CarbonChain v2."""

    def __init__(
        self,
        verifier_name: str = "EPU_Decentralized_Carbon_Auditor",
        pinata_jwt: Optional[str] = None,
    ) -> None:
        self.verifier_name = verifier_name
        self.pinata_jwt = pinata_jwt if pinata_jwt is not None else os.environ.get("PINATA_JWT")

    @staticmethod
    def compute_content_hash(metadata: Dict[str, Any]) -> str:
        """Tính mã băm SHA-256 tất định trước khi gắn trường `content_hash`."""
        clone = {k: v for k, v in metadata.items()}
        props = dict(clone.get("properties", {}))
        props.pop("content_hash", None)
        clone["properties"] = props
        canonical = json.dumps(clone, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    @staticmethod
    def buffer_percent_to_bps(buffer_percent: float | int) -> int:
        """Chuyển đổi tỷ lệ Buffer Pool (10–20%) sang basis points (1000–2000)."""
        bps_dec = Decimal(str(buffer_percent)) * 100
        if bps_dec != bps_dec.to_integral_value():
            raise ValueError("permanence_risk_buffer must map to integer basis points")
        bps = int(bps_dec)
        if not 1000 <= bps <= 2000:
            raise ValueError(f"Buffer Pool phải trong khoảng 10%–20% (1000–2000 bps), nhận {bps}")
        return bps

    def pin_to_pinata(self, metadata: Dict[str, Any], name: Optional[str] = None) -> tuple[str, str]:
        """
        Ghim JSON metadata lên Pinata IPFS nếu có PINATA_JWT;
        ngược lại trả về IPFS CID mô phỏng tất định từ SHA-256.
        Returns: (ipfs_uri, mode) với mode in {"pinata", "simulated"}
        """
        digest_hex = self.compute_content_hash(metadata)
        if not self.pinata_jwt:
            return f"ipfs://QmCarbon{digest_hex[:40]}", "simulated"

        payload = {
            "pinataContent": metadata,
            "pinataMetadata": {"name": name or metadata.get("properties", {}).get("project_id", "carbon-lot")},
        }
        req = urllib.request.Request(
            "https://api.pinata.cloud/pinning/pinJSONToIPFS",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.pinata_jwt}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.URLError as exc:
            raise RuntimeError(f"Pinata IPFS upload failed: {exc}") from exc

        cid = body.get("IpfsHash")
        if not cid:
            raise RuntimeError(f"Pinata response missing IpfsHash: {body}")
        return f"ipfs://{cid}", "pinata"

    def verify_and_package_project(
        self,
        project_data: Dict[str, Any],
        validate_schema: bool = True,
        pin_ipfs: bool = False,
    ) -> Dict[str, Any]:
        """Thẩm tra hồ sơ dự án giảm phát thải và đóng gói Metadata tuân thủ METADATA_SCHEMA.json."""
        required_fields = [
            "project_id",
            "project_name",
            "standard",
            "vintage_year",
            "co2_reduction_tCO2e",
            "developer_address",
        ]
        for field in required_fields:
            if field not in project_data:
                raise ValueError(f"Thiếu trường dữ liệu bắt buộc: {field}")

        amount = project_data["co2_reduction_tCO2e"]
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
            raise ValueError("Khối lượng giảm phát thải CO2 (tCO2e) phải là số nguyên dương")

        standard = project_data["standard"]
        if standard not in STANDARD_CATEGORIES:
            raise ValueError(f"Tiêu chuẩn không được hỗ trợ: {standard}")

        project_type = project_data.get("project_type", "FORESTRY_AFOLU")
        if project_type not in ASSET_CLASSES:
            raise ValueError(f"Loại hình dự án không hợp lệ: {project_type}")

        vintage_year = int(project_data["vintage_year"])
        vintage_window = project_data.get(
            "vintage_window", {"start_year": vintage_year, "end_year": vintage_year}
        )
        asset_class = project_data.get("asset_class", ASSET_CLASSES[project_type])
        standard_category = project_data.get("standard_category", STANDARD_CATEGORIES[standard])
        is_fungible_pool = bool(project_data.get("is_fungible_pool", True))
        buffer_pct = project_data.get("permanence_risk_buffer", 15)
        buffer_bps = self.buffer_percent_to_bps(buffer_pct)
        verified_at = int(project_data.get("verified_at", int(time.time())))

        props: Dict[str, Any] = {
            "project_id": project_data["project_id"],
            "standard": standard,
            "methodology": project_data.get(
                "methodology", DEFAULT_METHODOLOGIES.get(project_type, "VM0007 - Carbon Methodology")
            ),
            "project_type": project_type,
            "vintage_year": vintage_year,
            "total_issued_tCO2e": amount,
            "country": project_data.get("country", "VN"),
            "region": project_data.get("region", "Tây Bắc"),
            "developer": project_data["developer_address"],
            "verifier": project_data.get("verifier", self.verifier_name),
            "verified_at": verified_at,
            "status": project_data.get("status", "VERIFIED_ACTIVE"),
            "additionality": project_data.get("additionality", "PROVEN"),
            "permanence_risk_buffer": buffer_pct,
            "corresponding_adjustment": bool(project_data.get("corresponding_adjustment", False)),
            "asset_class": asset_class,
            "standard_category": standard_category,
            "vintage_window": vintage_window,
            "is_fungible_pool": is_fungible_pool,
        }

        if is_fungible_pool:
            props["fungibility_group_id"] = project_data.get(
                "fungibility_group_id",
                f"{asset_class}_{vintage_window['start_year']}-{vintage_window['end_year']}_{standard_category}",
            )

        for optional_key in (
            "developer_name",
            "verification_body_id",
            "verification_report_uri",
            "vintage_period",
            "serial_number_range",
            "coordinates",
            "sdg_contributions",
        ):
            if optional_key in project_data:
                props[optional_key] = project_data[optional_key]

        metadata: Dict[str, Any] = {
            "name": f"Carbon Credit - {project_data['project_name']} ({vintage_year})",
            "description": f"Verified Carbon Credit under standard {standard}",
            "image": project_data.get("image", "ipfs://bafybeihdwdcefgh4dqkjv678projectcoverimage"),
            "decimals": 0,
            "unit": "tCO2e",
            "price_unit": "USDC",
            "price_decimals": 6,
            "properties": props,
        }

        if validate_schema:
            from scripts.validate_metadata import validate_metadata

            errors = validate_metadata(metadata)
            if errors:
                raise ValueError(f"Metadata không đạt chuẩn METADATA_SCHEMA.json: {'; '.join(errors)}")

        content_hash_hex = self.compute_content_hash(metadata)
        metadata["properties"]["content_hash"] = "0x" + content_hash_hex

        if pin_ipfs:
            ipfs_uri, ipfs_mode = self.pin_to_pinata(metadata, name=project_data["project_id"])
        else:
            ipfs_uri, ipfs_mode = f"ipfs://QmCarbon{content_hash_hex[:40]}", "simulated"

        buffer_amount = (amount * buffer_bps) // 10000
        circulating_amount = amount - buffer_amount

        return {
            "is_valid": True,
            "project_id": project_data["project_id"],
            "ipfs_uri": ipfs_uri,
            "ipfs_mode": ipfs_mode,
            "metadata_hash": "0x" + content_hash_hex,
            "approved_amount": amount,
            "circulating_amount": circulating_amount,
            "buffer_amount": buffer_amount,
            "buffer_bps": buffer_bps,
            "metadata": metadata,
        }


if __name__ == "__main__":
    agent = MRVVerificationAgent()
    sample_project = {
        "project_id": "VN-FOR-2026-001",
        "project_name": "Dự án Trồng Rừng Phòng Hộ Tây Bắc",
        "standard": "Verra VCS + CCB",
        "project_type": "FORESTRY_AFOLU",
        "vintage_year": 2026,
        "co2_reduction_tCO2e": 5000,
        "developer_address": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
        "region": "Sơn La",
        "permanence_risk_buffer": 15,
    }

    print("--- THẨM ĐỊNH HỒ SƠ DỰ ÁN GIẢM PHÁT THẢI (MRV AGENT V2) ---")
    verified = agent.verify_and_package_project(sample_project)
    print(f"Dự án: {sample_project['project_name']}")
    print("Trạng thái: ĐÃ XÁC THỰC (VALID & SCHEMA-COMPLIANT)")
    print(f"Tổng phê duyệt: {verified['approved_amount']} tCO2e | Lưu hành (85%): {verified['circulating_amount']} | Buffer (15%): {verified['buffer_amount']}")
    print(f"IPFS CID ({verified['ipfs_mode']}): {verified['ipfs_uri']}")
    print(f"Mã Hash toàn vẹn (bytes32): {verified['metadata_hash']}")
