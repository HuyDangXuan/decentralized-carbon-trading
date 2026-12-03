"""
Sub-Agent 4: Carbon Oracle & Price Monitoring Agent
Chịu trách nhiệm:
1. Cung cấp giá carbon tham chiếu từ các nguồn dữ liệu thị trường (Benchmark Pricing).
2. Thiết lập biên độ trần/sàn (Circuit Breakers) theo chuẩn SRS FR-05 (mặc định ±20%,
   có thể cấu hình) với đơn vị số nguyên micro-USDC (1 USDC = 10^6 micro-USDC).
3. Cảnh báo hành vi giá bất thường hoặc ngoài biên độ an toàn cho Matching Engine & Frontend.
"""
from __future__ import annotations

import os
import sys
from typing import Any, Dict, Optional, Tuple

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

MICRO_USDC_SCALE = 1_000_000
DEFAULT_ORACLE_DEVIATION_PCT = 0.20  # Chuẩn SRS §4 FR-05 (±20%)


class CarbonOracleAgent:
    """Tác tử cung cấp giá tham chiếu và kiểm tra dải giá an toàn micro-USDC."""

    def __init__(
        self,
        allowed_deviation_pct: Optional[float] = None,
        reference_prices_micro: Optional[Dict[str, int]] = None,
        token_project_types: Optional[Dict[int, str]] = None,
    ) -> None:
        if allowed_deviation_pct is None:
            env_dev = os.environ.get("ORACLE_DEVIATION_PCT")
            allowed_deviation_pct = float(env_dev) if env_dev else DEFAULT_ORACLE_DEVIATION_PCT
        if not 0 < allowed_deviation_pct < 1:
            raise ValueError("allowed_deviation_pct must be strictly between 0 and 1")

        self.allowed_deviation_pct = float(allowed_deviation_pct)
        # Giá tham chiếu bằng micro-USDC (số nguyên chính xác, 1 USDC = 1_000_000)
        self.reference_prices_micro: Dict[str, int] = reference_prices_micro or {
            "FORESTRY_AFOLU": 14_500_000,      # $14.50 / tCO2e
            "RENEWABLE_ENERGY": 8_200_000,     # $8.20 / tCO2e
            "ENERGY_EFFICIENCY": 6_800_000,    # $6.80 / tCO2e
            "COOKSTOVE": 7_500_000,            # $7.50 / tCO2e
            "BLUE_CARBON": 18_000_000,         # $18.00 / tCO2e
        }
        # Ánh xạ mặc định tokenId -> loại dự án (Lot #101: Rừng Tây Bắc)
        self.token_project_types: Dict[int, str] = token_project_types or {
            101: "FORESTRY_AFOLU",
        }
        # Giữ thuộc tính USD float để tương thích ngược
        self.reference_prices: Dict[str, float] = {
            k: v / MICRO_USDC_SCALE for k, v in self.reference_prices_micro.items()
        }

    def resolve_project_type(
        self,
        token_id: Optional[int] = None,
        project_type: Optional[str] = None,
    ) -> str:
        if project_type:
            return project_type
        if token_id is not None and token_id in self.token_project_types:
            return self.token_project_types[token_id]
        return "FORESTRY_AFOLU"

    def register_token(self, token_id: int, project_type: str) -> None:
        self.token_project_types[int(token_id)] = project_type

    def get_price_corridor_micro(
        self,
        token_id: Optional[int] = None,
        project_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Trả về thông số dải giá an toàn bằng số nguyên micro-USDC cho API & Engine."""
        resolved_type = self.resolve_project_type(token_id=token_id, project_type=project_type)
        base_micro = self.reference_prices_micro.get(resolved_type, 10_000_000)
        bps = round(self.allowed_deviation_pct * 10_000)
        floor_micro = (base_micro * (10_000 - bps)) // 10_000
        ceiling_micro = (base_micro * (10_000 + bps)) // 10_000
        return {
            "token_id": token_id,
            "project_type": resolved_type,
            "deviation_pct": self.allowed_deviation_pct,
            "reference_micro_usdc": base_micro,
            "floor_micro_usdc": floor_micro,
            "ceiling_micro_usdc": ceiling_micro,
            "reference_usd": round(base_micro / MICRO_USDC_SCALE, 6),
            "floor_usd": round(floor_micro / MICRO_USDC_SCALE, 6),
            "ceiling_usd": round(ceiling_micro / MICRO_USDC_SCALE, 6),
        }

    def inspect_order_price_micro(
        self,
        price_per_unit: int,
        token_id: Optional[int] = None,
        project_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Kiểm tra lệnh theo giá micro-USDC (int); trả về payload chuẩn SRS FR-05."""
        if not isinstance(price_per_unit, int) or isinstance(price_per_unit, bool) or price_per_unit <= 0:
            raise ValueError("price_per_unit must be a positive integer (micro-USDC)")

        corridor = self.get_price_corridor_micro(token_id=token_id, project_type=project_type)
        floor_micro = corridor["floor_micro_usdc"]
        ceiling_micro = corridor["ceiling_micro_usdc"]
        price_usd = price_per_unit / MICRO_USDC_SCALE

        if price_per_unit < floor_micro:
            return {
                **corridor,
                "valid": False,
                "error_code": "PRICE_OUT_OF_BOUNDS",
                "detail": (
                    f"CẢNH BÁO: Giá đặt (${price_usd:.2f}) thấp hơn giá sàn Oracle "
                    f"(${corridor['floor_usd']:.2f} / {floor_micro} micro-USDC)"
                ),
            }
        if price_per_unit > ceiling_micro:
            return {
                **corridor,
                "valid": False,
                "error_code": "PRICE_OUT_OF_BOUNDS",
                "detail": (
                    f"CẢNH BÁO: Giá đặt (${price_usd:.2f}) vượt quá giá trần Oracle "
                    f"(${corridor['ceiling_usd']:.2f} / {ceiling_micro} micro-USDC)"
                ),
            }
        return {
            **corridor,
            "valid": True,
            "error_code": None,
            "detail": "HỢP LỆ: Giá nằm trong dải giao dịch an toàn",
        }

    def get_price_corridor(self, project_type: str) -> Tuple[float, float, float]:
        """API tương thích ngược: trả về (giá tham chiếu, giá sàn, giá trần) theo USD."""
        corridor = self.get_price_corridor_micro(project_type=project_type)
        return (
            round(corridor["reference_usd"], 2),
            round(corridor["floor_usd"], 2),
            round(corridor["ceiling_usd"], 2),
        )

    def inspect_order_price(self, project_type: str, order_price: float) -> Tuple[bool, str]:
        """API tương thích ngược: kiểm tra lệnh giá USD float."""
        micro = round(order_price * MICRO_USDC_SCALE)
        if micro <= 0:
            return False, "CẢNH BÁO: Giá đặt phải lớn hơn 0"
        res = self.inspect_order_price_micro(micro, project_type=project_type)
        return bool(res["valid"]), str(res["detail"])


if __name__ == "__main__":
    oracle = CarbonOracleAgent()
    corridor = oracle.get_price_corridor_micro(token_id=101)

    print("--- TÁC TỬ ORACLE & GIÁM SÁT GIÁ CARBON (V2 MICRO-USDC) ---")
    print(f"Loại hình tín chỉ (Lot #101): {corridor['project_type']} (±{int(corridor['deviation_pct']*100)}%)")
    print(f"Giá tham chiếu: ${corridor['reference_usd']:.2f} ({corridor['reference_micro_usdc']} micro-USDC)")
    print(f"Dải giá an toàn: [${corridor['floor_usd']:.2f} <-> ${corridor['ceiling_usd']:.2f}]")

    for p in [5.0, 14.0, 25.0]:
        valid, msg = oracle.inspect_order_price("FORESTRY_AFOLU", p)
        print(f"Kiểm tra lệnh giá ${p:5.2f} -> {msg}")
