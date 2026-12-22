"""
===============================================================================
Bengü Taş (Arşiv / Pasif Fine-Tune Klasörü) — Transfer Learning CRNN Modeli
-------------------------------------------------------------------------------
Not: Önceki latin_g2 tabanlı transfer-learning karşılaştırmasına ait pasif
model tanımıdır. Aktif sıfırdan model backend/my_model/bengu_ml/domain/crnn.py'dir.
===============================================================================
"""

from collections import OrderedDict
import math
import numpy as np
from PIL import Image
import torch
import torch.nn as nn

from bengu_ml.config import IMG_H, LATIN_G2_CHARACTERS, MAX_W, MIN_W, TURKISH_VOCAB


class BidirectionalLSTM(nn.Module):
    def __init__(self, input_size: int, hidden_size: int, output_size: int):
        super().__init__()
        self.rnn = nn.LSTM(input_size, hidden_size, bidirectional=True, batch_first=True)
        self.linear = nn.Linear(hidden_size * 2, output_size)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        recurrent, _ = self.rnn(x)
        return self.linear(recurrent)


class VGGFeatureExtractor(nn.Module):
    """EasyOCR Gen2 VGG Omurga Ağ Mimarisi (imgH=64 için 3xW' özellik haritası üretir)."""

    def __init__(self, input_channel: int = 1, output_channel: int = 256):
        super().__init__()
        oc = [output_channel // 8, output_channel // 4, output_channel // 2, output_channel]
        self.ConvNet = nn.Sequential(
            nn.Conv2d(input_channel, oc[0], 3, 1, 1), nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            nn.Conv2d(oc[0], oc[1], 3, 1, 1), nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            nn.Conv2d(oc[1], oc[2], 3, 1, 1), nn.ReLU(True),
            nn.Conv2d(oc[2], oc[2], 3, 1, 1), nn.ReLU(True),
            nn.MaxPool2d((2, 1), (2, 1)),
            nn.Conv2d(oc[2], oc[3], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[3]), nn.ReLU(True),
            nn.Conv2d(oc[3], oc[3], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[3]), nn.ReLU(True),
            nn.MaxPool2d((2, 1), (2, 1)),
            nn.Conv2d(oc[3], oc[3], 2, 1, 0), nn.ReLU(True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.ConvNet(x)


class BenguCRNN(nn.Module):
    """Transfer Learning ile Türkçe El Yazısına Uyarlanmış CRNN Modeli."""

    def __init__(
        self,
        num_class: int = len(TURKISH_VOCAB),
        input_channel: int = 1,
        output_channel: int = 256,
        hidden_size: int = 256,
    ):
        super().__init__()
        self.FeatureExtraction = VGGFeatureExtractor(input_channel, output_channel)
        self.SequenceModeling = nn.Sequential(
            BidirectionalLSTM(output_channel, hidden_size, hidden_size),
            BidirectionalLSTM(hidden_size, hidden_size, hidden_size),
        )
        self.Prediction = nn.Linear(hidden_size, num_class)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        visual = self.FeatureExtraction(x)
        visual = visual.mean(dim=2).permute(0, 2, 1)
        contextual = self.SequenceModeling(visual)
        return self.Prediction(contextual)


def load_pretrained_latin_g2(checkpoint_path: str, target_vocab: list[str] | None = None) -> BenguCRNN:
    """GitHub latin_g2.pth ağırlıklarını (VGG + BiLSTM + eşleşen Türkçe başlık satırları) yükler."""
    vocab = target_vocab or TURKISH_VOCAB
    model = BenguCRNN(num_class=len(vocab))

    raw_sd = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
    clean_sd = OrderedDict(
        (k[7:] if k.startswith("module.") else k, v) for k, v in raw_sd.items()
    )

    backbone_sd = OrderedDict(
        (k, v) for k, v in clean_sd.items() if not k.startswith("Prediction.")
    )
    missing, unexpected = model.load_state_dict(backbone_sd, strict=False)
    if set(missing) != {"Prediction.weight", "Prediction.bias"} or unexpected:
        raise RuntimeError(f"Beklenmeyen ağırlık uyuşmazlığı: missing={missing}, unexpected={unexpected}")

    src_w, src_b = clean_sd["Prediction.weight"], clean_sd["Prediction.bias"]
    src_index = {ch: idx for idx, ch in enumerate(["[blank]"] + list(LATIN_G2_CHARACTERS))}

    transferred = 0
    with torch.no_grad():
        for dst_idx, ch in enumerate(vocab):
            if ch in src_index:
                s_idx = src_index[ch]
                model.Prediction.weight[dst_idx].copy_(src_w[s_idx])
                model.Prediction.bias[dst_idx].copy_(src_b[s_idx])
                transferred += 1

    print(
        f"[Transfer Learning] latin_g2.pth yüklendi: VGG+BiLSTM omurgası hazır, "
        f"{transferred}/{len(vocab)} karakter başlığı ağırlığı aktarıldı."
    )
    return model


def ctc_greedy_decode(indices: list[int], vocab: list[str] | None = None) -> str:
    """CTC indeks dizisini tekrarları ve [blank] tokenlarını temizleyerek metne çevirir."""
    v = vocab or TURKISH_VOCAB
    out: list[str] = []
    prev = -1
    for idx in indices:
        if idx != 0 and idx != prev and 0 <= idx < len(v):
            out.append(v[idx])
        prev = idx
    return "".join(out)


def normalize_crnn_image(img: Image.Image, img_h: int = IMG_H, max_w: int = MAX_W) -> np.ndarray:
    """Tek bir PIL görüntüsünü img_h yüksekliğine oranlar ve [-1, 1] normalize eder."""
    w, h = img.size
    ratio = w / float(max(1, h))
    new_w = max(32, min(max_w, int(math.ceil(img_h * ratio))))
    im_res = img.convert("L").resize((new_w, img_h), Image.Resampling.BICUBIC)
    arr = np.array(im_res, dtype=np.float32) / 255.0
    return (arr - 0.5) / 0.5


def pad_crnn_arrays(
    arrays: list[np.ndarray],
    img_h: int = IMG_H,
    min_w: int = MIN_W,
    max_w: int = MAX_W,
) -> torch.Tensor:
    """Normalize edilmiş gri tonlama dizilerini sağ kenar pikseli ile batch genişliğine pad eder."""
    max_curr = max(a.shape[1] for a in arrays)
    batch_w = min(max_w, max(min_w, int(math.ceil(max_curr / 16.0) * 16)))

    tensors = []
    for arr in arrays:
        nw = arr.shape[1]
        padded = np.empty((1, img_h, batch_w), dtype=np.float32)
        padded[0, :, :nw] = arr
        if nw < batch_w:
            padded[0, :, nw:] = np.repeat(arr[:, -1:], batch_w - nw, axis=1)
        tensors.append(torch.from_numpy(padded))

    return torch.stack(tensors, dim=0)


def levenshtein_distance(a, b) -> int:
    """İki dizi/metin arasındaki Levenshtein düzenleme mesafesini hesaplar."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]
