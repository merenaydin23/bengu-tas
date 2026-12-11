"""
BengüCRNN — GitHub (JaidedAI/EasyOCR latin_g2) Tabanlı Transfer Learning Modeli
Mimari: VGG FeatureExtractor + 2x Bidirectional LSTM + CTC Prediction Head
Giriş: [Batch, 1, 64, Width] (Normalize edilmiş gri tonlama satır/kelime görüntüsü, [-1, 1])
Çıkış: [Batch, TimeSteps, NumClasses] (CTC karakter olasılık lojitleri)
"""

from collections import OrderedDict
import math
import numpy as np
from PIL import Image
import torch
import torch.nn as nn

from config import IMG_H, MAX_W, MIN_W

# EasyOCR v1.3 latin_g2 resmi karakter listesi (351 karakter + 1 [blank] = 352 sınıf)
LATIN_G2_CHARACTERS = (
    " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
    "ªÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ"
    "ĀāĂăĄąĆćČčĎďĐđĒēĖėĘęĚěĞğĨĩĪīĮįİıĶķĹĺĻļĽľŁłŃńŅņŇňŒœŔŕŘřŚśŞşŠšŤťŨũŪūŮůŲųŸŹźŻżŽž"
    "ƏƠơƯưȘșȚțə̇ḌḍḶḷṀṁṂṃṄṅṆṇṬṭẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặẸẹẺẻẼẽẾếỀềỂểỄễỆệỈỉỊịỌọỎỏỐốỒồỔổỖỗỘộ"
    "ỚớỜờỞởỠỡỢợỤụỦủỨứỪừỬửỮữỰựỲỳỴỵỶỷỸỹ€"
)

# Bengü Taş Türkçe Odaklı CTC Karakter Kümesi (80 token: [blank] + 79 karakter)
TURKISH_CHARACTERS = (
    " 0123456789"
    "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZQWX"
    "abcçdefgğhıijklmnoöprsştuüvyzqwx"
    ".,'-:!?"
)

TURKISH_VOCAB = ["[blank]"] + list(TURKISH_CHARACTERS)
NUM_CLASSES = len(TURKISH_VOCAB)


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
    """
    Transfer Learning ile Türkçe El Yazısına Uyarlanmış CRNN Modeli.
    Önceden eğitilmiş latin_g2.pth ağırlıkları ile başlatılır ve
    CTC kayıp fonksiyonu ile uçtan uca kelime/satır tanımak üzere fine-tune edilir.
    """

    def __init__(
        self,
        num_class: int = NUM_CLASSES,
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
        # x: [B, 1, 64, W] -> VGG çıkışı: [B, 256, 3, W']
        visual = self.FeatureExtraction(x)
        # Yükseklik ekseni üzerinden ortalama (ONNX dinamik genişlik uyumlu) -> [B, W', 256]
        visual = visual.mean(dim=2).permute(0, 2, 1)
        contextual = self.SequenceModeling(visual)
        logits = self.Prediction(contextual)
        return logits


def load_pretrained_latin_g2(checkpoint_path: str, target_vocab: list[str] | None = None) -> BenguCRNN:
    """
    GitHub'dan indirilen EasyOCR latin_g2.pth ağırlıklarını yükler.
    1. VGG FeatureExtraction + BiLSTM SequenceModeling katmanlarını birebir aktarır.
    2. 352 sınıflı Prediction katmanından Türkçe hedef sözlüğe eşleşen karakter satırlarını
       (Ç, Ğ, İ, Ö, Ş, Ü, A-Z, a-z, 0-9 vb.) kopyalayarak Transfer Learning başlatır.
    """
    vocab = target_vocab or TURKISH_VOCAB
    model = BenguCRNN(num_class=len(vocab))

    raw_sd = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
    clean_sd = OrderedDict()
    for k, v in raw_sd.items():
        clean_k = k[7:] if k.startswith("module.") else k
        clean_sd[clean_k] = v

    # FeatureExtraction ve SequenceModeling ağırlıklarını yükle
    backbone_sd = OrderedDict(
        (k, v) for k, v in clean_sd.items() if not k.startswith("Prediction.")
    )
    missing, unexpected = model.load_state_dict(backbone_sd, strict=False)
    expected_missing = {"Prediction.weight", "Prediction.bias"}
    if set(missing) != expected_missing or unexpected:
        raise RuntimeError(f"Beklenmeyen ağırlık uyuşmazlığı: missing={missing}, unexpected={unexpected}")

    # Prediction katmanı için latin_g2'den birebir karakter ağırlığı transferi
    src_w = clean_sd["Prediction.weight"]  # [352, 256]
    src_b = clean_sd["Prediction.bias"]    # [352]
    src_vocab = ["[blank]"] + list(LATIN_G2_CHARACTERS)
    src_index = {ch: idx for idx, ch in enumerate(src_vocab)}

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

