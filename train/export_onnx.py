"""
BengüCRNN — PyTorch -> ONNX Dışa Aktarma ve Doğrulama Scripti
Eğitilen bengu_crnn.pt ağırlıklarını public/model/bengu_crnn.onnx dosyasına aktarır
ve ONNX Runtime ile PyTorch çıktı tutarlılığını test eder.
"""

import json
import os
import sys

import numpy as np
import onnxruntime as ort
import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config import BEST_WEIGHTS_PATH, IMG_H, ONNX_PATH, PUBLIC_MODEL_DIR, VOCAB_PATH
from model import TURKISH_VOCAB, BenguCRNN, ctc_greedy_decode


def export_onnx():
    if not os.path.exists(BEST_WEIGHTS_PATH):
        raise FileNotFoundError(f"Ağırlık dosyası bulunamadı: {BEST_WEIGHTS_PATH}")

    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)

    model = BenguCRNN(num_class=len(TURKISH_VOCAB))
    model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location="cpu", weights_only=True))
    model.eval()

    dummy_input = torch.randn(1, 1, IMG_H, 256)
    print(f"ONNX dışa aktarımı başlatılıyor: {ONNX_PATH}")

    torch.onnx.export(
        model,
        dummy_input,
        ONNX_PATH,
        export_params=True,
        opset_version=17,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["output"],
        dynamic_axes={"input": {0: "batch", 3: "width"}, "output": {0: "batch", 1: "seq_len"}},
        dynamo=False,
    )

    with open(VOCAB_PATH, "w", encoding="utf-8") as f:
        json.dump(TURKISH_VOCAB, f, ensure_ascii=False, indent=2)

    # PyTorch vs ONNX Runtime doğrulaması (farklı genişliklerde)
    sess = ort.InferenceSession(ONNX_PATH, providers=["CPUExecutionProvider"])
    max_err = 0.0
    for w in (96, 192, 320, 448):
        test_x = torch.randn(1, 1, IMG_H, w)
        with torch.no_grad():
            pt_out = model(test_x).numpy()
        ort_out = sess.run(["output"], {"input": test_x.numpy()})[0]
        diff = float(np.max(np.abs(pt_out - ort_out)))
        max_err = max(max_err, diff)
        assert pt_out.shape == ort_out.shape, f"Şekil uyuşmazlığı: {pt_out.shape} vs {ort_out.shape}"
        assert ctc_greedy_decode(pt_out.argmax(-1)[0].tolist()) == ctc_greedy_decode(ort_out.argmax(-1)[0].tolist())

    size_mb = os.path.getsize(ONNX_PATH) / (1024 * 1024)
    print(f"ONNX Doğrulaması Başarılı! Dosya: {ONNX_PATH} ({size_mb:.2f} MB), Maks Sayısal Fark: {max_err:.2e}")


if __name__ == "__main__":
    export_onnx()
