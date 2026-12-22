"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — PyTorch -> ONNX Dışa Aktarma Aracı (CLI)
-------------------------------------------------------------------------------
Görevi: Eğitilmiş bengu_crnn_best.pt kontrol noktasını tarayıcı WebAssembly
(onnxruntime-web) uyumlu 14,42 MB bengu_crnn.onnx dosyasına dönüştürür ve
PyTorch ile ONNX Runtime çıktıları arasındaki sayısal farkı doğrular.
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
