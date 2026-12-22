"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — ONNX Dışa Aktarma & Doğrulama (Application)
-------------------------------------------------------------------------------
Görevi: En iyi PyTorch ağırlığını dinamik genişlikli ONNX Opset 17 formatına
aktarır, vocab.json ile birlikte frontend/public/model/ dizinine kopyalar ve
PyTorch–ONNX Runtime maksimum mutlak hata değerini test ederek doğrular.
===============================================================================
"""

import json
import os
import shutil

import numpy as np
import onnxruntime as ort
import torch

from bengu_ml.config import BEST_WEIGHTS_PATH, IMG_H, LOCAL_MODEL_DIR, ONNX_PATH, PUBLIC_MODEL_DIR, TURKISH_VOCAB, VOCAB_PATH
from bengu_ml.domain.crnn import BenguCRNN, ctc_greedy_decode


def export_onnx() -> None:
    if not os.path.exists(BEST_WEIGHTS_PATH):
        raise FileNotFoundError(f"Ağırlık dosyası bulunamadı: {BEST_WEIGHTS_PATH}")

    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)
    os.makedirs(LOCAL_MODEL_DIR, exist_ok=True)
    model = BenguCRNN(num_class=len(TURKISH_VOCAB))
    model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location="cpu", weights_only=True))
    model.eval()

    dummy_input = torch.randn(1, 1, IMG_H, 256)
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

    shutil.copy2(ONNX_PATH, os.path.join(LOCAL_MODEL_DIR, "bengu_crnn.onnx"))
    shutil.copy2(VOCAB_PATH, os.path.join(LOCAL_MODEL_DIR, "vocab.json"))

    sess = ort.InferenceSession(ONNX_PATH, providers=["CPUExecutionProvider"])
    max_err = 0.0
    prev_mkldnn = torch.backends.mkldnn.enabled
    torch.backends.mkldnn.enabled = False
    try:
        for w in (96, 192, 320, 448):
            test_x = torch.randn(1, 1, IMG_H, w)
            with torch.no_grad():
                pt_out = model(test_x).numpy()
            ort_out = sess.run(["output"], {"input": test_x.numpy()})[0]
            max_err = max(max_err, float(np.max(np.abs(pt_out - ort_out))))
            assert pt_out.shape == ort_out.shape
            assert ctc_greedy_decode(pt_out.argmax(-1)[0].tolist()) == ctc_greedy_decode(ort_out.argmax(-1)[0].tolist())
    finally:
        torch.backends.mkldnn.enabled = prev_mkldnn

    size_mb = os.path.getsize(ONNX_PATH) / (1024 * 1024)
    print(f"ONNX Doğrulaması Başarılı! Dosya: {ONNX_PATH} ({size_mb:.2f} MB), Maks Sayısal Fark: {max_err:.2e}")
