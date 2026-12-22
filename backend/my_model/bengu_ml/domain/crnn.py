"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — BengüCRNN Mimarisi & Metrikler (Domain Layer)
-------------------------------------------------------------------------------
Görevi: 3.778.355 parametreli tam BatchNorm destekli 7 katmanlı VGG özellik
çıkarıcı + 2 katmanlı Çift Yönlü LSTM (256 gizli boyut) + 83 sınıflı CTC
mimarisini tanımlar. Hiçbir hazır ağırlık kullanmadan Kaiming He, Orthogonal
ve Xavier dağılımlarıyla %100 sıfırdan başlatılır.
===============================================================================
"""

import math
import numpy as np
from PIL import Image
import torch
import torch.nn as nn

from bengu_ml.config import IMG_H, MAX_W, MIN_W, TURKISH_VOCAB


class BidirectionalLSTM(nn.Module):
    def __init__(self, input_size: int, hidden_size: int, output_size: int, dropout: float = 0.1):
        super().__init__()
        self.rnn = nn.LSTM(input_size, hidden_size, bidirectional=True, batch_first=True)
        self.drop = nn.Dropout(dropout)
        self.linear = nn.Linear(hidden_size * 2, output_size)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        recurrent, _ = self.rnn(x)
        return self.linear(self.drop(recurrent))


class VGGFeatureExtractor(nn.Module):
    """Sıfırdan CTC yakınsaması için tam BatchNorm'lu VGG omurgası (imgH=64 -> 3xW' özellik haritası)."""

    def __init__(self, input_channel: int = 1, output_channel: int = 256):
        super().__init__()
        oc = [output_channel // 8, output_channel // 4, output_channel // 2, output_channel]
        self.ConvNet = nn.Sequential(
            nn.Conv2d(input_channel, oc[0], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[0]),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            nn.Conv2d(oc[0], oc[1], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[1]),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            nn.Conv2d(oc[1], oc[2], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[2]),
            nn.ReLU(True),
            nn.Conv2d(oc[2], oc[2], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[2]),
            nn.ReLU(True),
            nn.MaxPool2d((2, 1), (2, 1)),
            nn.Conv2d(oc[2], oc[3], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[3]),
            nn.ReLU(True),
            nn.Conv2d(oc[3], oc[3], 3, 1, 1, bias=False),
            nn.BatchNorm2d(oc[3]),
            nn.ReLU(True),
            nn.MaxPool2d((2, 1), (2, 1)),
            nn.Conv2d(oc[3], oc[3], 2, 1, 0, bias=False),
            nn.BatchNorm2d(oc[3]),
            nn.ReLU(True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.ConvNet(x)


class BenguCRNN(nn.Module):
    """%100 Sıfırdan (From-Scratch) Türkçe El Yazısı CRNN Modeli."""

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
            BidirectionalLSTM(output_channel, hidden_size, hidden_size, dropout=0.1),
            BidirectionalLSTM(hidden_size, hidden_size, hidden_size, dropout=0.1),
        )
        self.Prediction = nn.Linear(hidden_size, num_class)
        self._init_from_scratch_weights()

    def _init_from_scratch_weights(self) -> None:
        """Kaiming He (Conv), Orthogonal (LSTM) ve Xavier (Linear) ile temiz sıfırdan başlatma."""
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight, mode="fan_out", nonlinearity="relu")
                if m.bias is not None:
                    nn.init.zeros_(m.bias)
            elif isinstance(m, nn.BatchNorm2d):
                nn.init.ones_(m.weight)
                nn.init.zeros_(m.bias)
            elif isinstance(m, nn.LSTM):
                for name, param in m.named_parameters():
                    if "weight_ih" in name:
                        nn.init.xavier_uniform_(param.data)
                    elif "weight_hh" in name:
                        nn.init.orthogonal_(param.data)
                    elif "bias" in name:
                        nn.init.zeros_(param.data)
            elif isinstance(m, nn.Linear):
                nn.init.xavier_uniform_(m.weight)
                if m.bias is not None:
                    nn.init.zeros_(m.bias)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        visual = self.FeatureExtraction(x)
        visual = visual.mean(dim=2).permute(0, 2, 1)
        contextual = self.SequenceModeling(visual)
        return self.Prediction(contextual)


def create_scratch_model(target_vocab: list[str] | None = None) -> BenguCRNN:
    """Ön-eğitimli ağırlık kullanmadan %100 sıfırdan BenguCRNN oluşturur."""
    vocab = target_vocab or TURKISH_VOCAB
    model = BenguCRNN(num_class=len(vocab))
    total_params = sum(p.numel() for p in model.parameters())
    print(f"[From Scratch] Yeni BenguCRNN sıfırdan oluşturuldu ({total_params:,} parametre, rastgele başlangıç).")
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
    """Normalize edilmiş gri tonlama dizilerini saf beyaz (+1.0) ile batch genişliğine pad eder."""
    max_curr = max(a.shape[1] for a in arrays)
    batch_w = min(max_w, max(min_w, int(math.ceil(max_curr / 16.0) * 16)))

    tensors = []
    for arr in arrays:
        nw = arr.shape[1]
        padded = np.ones((1, img_h, batch_w), dtype=np.float32)
        padded[0, :, :nw] = arr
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
