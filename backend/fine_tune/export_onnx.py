"""
===============================================================================
Bengü Taş (Arşiv / Pasif Fine-Tune Klasörü) — ONNX Dışa Aktarma Aracı
-------------------------------------------------------------------------------
Not: Pasif fine-tune arşivine ait export betiğidir; canlı ONNX modeli
backend/my_model/export_onnx.py üzerinden üretilmektedir.
===============================================================================
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bengu_ml.application.exporter import export_onnx


def main() -> None:
    """Configure UTF-8 output streams and export the ONNX model."""
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    export_onnx()


if __name__ == "__main__":
    main()
