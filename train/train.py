"""
BengüCRNN — Gerçek Transfer Learning (Fine-Tuning) ve Değerlendirme Scripti
1. train/data/bengutas_dataset.db SQLite veritabanından eğitim/doğrulama/test verilerini yükler.
2. GitHub'dan indirilen EasyOCR latin_g2.pth ön-eğitimli ağırlıklarını aktarır.
3. Epoch 0 (Fine-tuning öncesi baz skor) ölçümünü yapar.
4. 2 Aşamalı Diferansiyel Öğrenme Oranı ile CTC Fine-Tuning gerçekleştirir.
5. Epoch grafikleri, kaynak bazlı test metrikleri ve görsel tahmin raporları üretir.
"""

import json
import math
import os
import random
import sqlite3
import sys
import time
from collections import defaultdict

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, Dataset

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
from config import (
    BEST_WEIGHTS_PATH,
    DATA_DIR,
    DB_PATH,
    IMG_H,
    MAX_W,
    PRETRAINED_PATH,
    PUBLIC_MODEL_DIR,
    REPORTS_DIR,
    SEED,
)
from model import (
    TURKISH_VOCAB,
    BenguCRNN,
    ctc_greedy_decode,
    load_pretrained_latin_g2,
    normalize_crnn_image,
    pad_crnn_arrays,
)

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

CHAR_TO_IDX = {ch: idx for idx, ch in enumerate(TURKISH_VOCAB)}


def levenshtein_distance(a: str, b: str) -> int:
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


class SQLiteHandwritingDataset(Dataset):
    """train/data/bengutas_dataset.db üzerinden el yazısı satır/kelime örneklerini okur."""

    def __init__(self, db_path: str, split: str, augment: bool = False):
        self.split = split
        self.augment = augment
        conn = sqlite3.connect(db_path)
        rows = conn.execute(
            """SELECT id, source_dataset, text_label, image_path, has_turkish_diacritic
               FROM samples WHERE split = ? ORDER BY id""",
            (split,),
        ).fetchall()
        conn.close()
        self.records = rows

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, idx: int):
        sample_id, source, label, rel_path, has_tr = self.records[idx]
        full_path = os.path.join(DATA_DIR, rel_path)
        img = Image.open(full_path).convert("L")

        if self.augment:
            if random.random() < 0.35:
                bg_fill = int(np.median(np.array(img)))
                angle = random.uniform(-3.5, 3.5)
                img = img.rotate(angle, resample=Image.Resampling.BILINEAR, expand=False, fillcolor=bg_fill)
            if random.random() < 0.25:
                bg_fill = int(np.median(np.array(img)))
                m = random.uniform(-0.10, 0.10)
                img = img.transform(img.size, Image.Transform.AFFINE, (1, m, 0, 0, 1, 0), resample=Image.Resampling.BILINEAR, fillcolor=bg_fill)
            if random.random() < 0.25:
                img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.25, 0.7)))
            if random.random() < 0.50:
                img = ImageEnhance.Contrast(img).enhance(random.uniform(0.75, 1.30))
            if random.random() < 0.50:
                img = ImageEnhance.Brightness(img).enhance(random.uniform(0.82, 1.18))
            if random.random() < 0.30:
                arr = np.array(img, dtype=np.float32) + np.random.normal(0, random.uniform(1.5, 4.5), (img.height, img.width))
                img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "L")

        return img, label, source, has_tr


def collate_crnn_batch(batch):
    """Değişken genişlikteki görüntüleri imgH=64'e oranlayıp batch içi ortak genişliğe pad eder."""
    norm_arrays = []
    labels = []
    sources = []
    has_tr_list = []

    for img, label, source, has_tr in batch:
        norm_arrays.append(normalize_crnn_image(img, IMG_H, MAX_W))
        labels.append(label)
        sources.append(source)
        has_tr_list.append(has_tr)

    images = pad_crnn_arrays(norm_arrays, IMG_H, max_w=MAX_W)

    # CTC hedef kodlama
    encoded_targets = []
    target_lengths = []
    for lbl in labels:
        seq = [CHAR_TO_IDX[ch] for ch in lbl if ch in CHAR_TO_IDX]
        if not seq:
            seq = [CHAR_TO_IDX[" "]]
        encoded_targets.extend(seq)
        target_lengths.append(len(seq))

    targets_tensor = torch.tensor(encoded_targets, dtype=torch.long)
    target_lengths_tensor = torch.tensor(target_lengths, dtype=torch.long)

    return images, targets_tensor, target_lengths_tensor, labels, sources, has_tr_list


@torch.no_grad()
def evaluate_model(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device):
    model.eval()
    total_loss = 0.0
    total_samples = 0

    total_chars = 0
    total_char_edits = 0
    total_words = 0
    total_word_edits = 0
    exact_matches = 0

    tr_chars = 0
    tr_edits = 0
    tr_exact = 0
    tr_count = 0

    by_source = defaultdict(lambda: {"chars": 0, "edits": 0, "exact": 0, "count": 0})
    showcase = []

    for images, targets, target_lengths, labels, sources, has_tr_list in loader:
        images = images.to(device, non_blocking=True)
        targets = targets.to(device, non_blocking=True)
        target_lengths = target_lengths.to(device, non_blocking=True)

        logits = model(images)  # [B, T, C]
        log_probs = logits.log_softmax(dim=2).permute(1, 0, 2)  # [T, B, C]
        input_lengths = torch.full((images.size(0),), logits.size(1), dtype=torch.long, device=device)

        loss = criterion(log_probs, targets, input_lengths, target_lengths)
        if torch.isfinite(loss):
            total_loss += loss.item() * images.size(0)
        total_samples += images.size(0)

        preds_idx = logits.argmax(dim=2).cpu().tolist()
        for i, seq in enumerate(preds_idx):
            pred = ctc_greedy_decode(seq).strip()
            gt = labels[i].strip()
            src = sources[i]
            is_tr = bool(has_tr_list[i])

            ed = levenshtein_distance(pred, gt)
            total_char_edits += ed
            total_chars += max(1, len(gt))
            if pred == gt:
                exact_matches += 1

            pred_words = pred.split()
            gt_words = gt.split()
            w_ed = levenshtein_distance(pred_words, gt_words)
            total_word_edits += w_ed
            total_words += max(1, len(gt_words))

            if is_tr:
                tr_count += 1
                tr_chars += max(1, len(gt))
                tr_edits += ed
                if pred == gt:
                    tr_exact += 1

            by_source[src]["count"] += 1
            by_source[src]["chars"] += max(1, len(gt))
            by_source[src]["edits"] += ed
            if pred == gt:
                by_source[src]["exact"] += 1

            if len(showcase) < 12 and is_tr:
                showcase.append((gt, pred, src))

    avg_loss = total_loss / max(1, total_samples)
    cer = (total_char_edits / max(1, total_chars)) * 100.0
    wer = (total_word_edits / max(1, total_words)) * 100.0
    exact_acc = (exact_matches / max(1, total_samples)) * 100.0
    tr_cer = (tr_edits / max(1, tr_chars)) * 100.0
    tr_exact_acc = (tr_exact / max(1, tr_count)) * 100.0

    source_metrics = {}
    for src, st in by_source.items():
        source_metrics[src] = {
            "count": st["count"],
            "cer": round((st["edits"] / max(1, st["chars"])) * 100.0, 2),
            "exact_acc": round((st["exact"] / max(1, st["count"])) * 100.0, 2),
        }

    return {
        "loss": round(avg_loss, 4),
        "cer": round(cer, 2),
        "wer": round(wer, 2),
        "exact_acc": round(exact_acc, 2),
        "tr_cer": round(tr_cer, 2),
        "tr_exact_acc": round(tr_exact_acc, 2),
        "source_metrics": source_metrics,
        "showcase": showcase,
    }


def save_training_plots(history: list[dict], out_path: str):
    epochs = [h["epoch"] for h in history]
    val_loss = [h["val_loss"] for h in history]
    val_cer = [h["val_cer"] for h in history]
    tr_cer = [h["val_tr_cer"] for h in history]
    exact_acc = [h["val_exact_acc"] for h in history]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5.2), facecolor="#0E1B2B")
    fig.suptitle(
        "BengüCRNN Transfer Learning Eğitimi (Başlangıç: EasyOCR latin_g2.pth)",
        color="#D4AF37",
        fontsize=13,
        fontweight="bold",
        y=0.98,
    )

    for ax in (ax1, ax2):
        ax.set_facecolor("#15263B")
        ax.tick_params(colors="#E5DFD5")
        ax.grid(True, alpha=0.2, color="#D4AF37")
        for sp in ax.spines.values():
            sp.set_color("#D4AF37")
            sp.set_alpha(0.4)

    # Panel 1: Loss & CER
    ax1.plot(epochs, val_cer, "o-", color="#E8B931", linewidth=2.2, label="Genel Val CER (%)")
    ax1.plot(epochs, tr_cer, "s--", color="#4ADE80", linewidth=2.0, label="Türkçe Özel (Ç,Ğ,İ,Ö,Ş,Ü) CER (%)")
    ax1.set_title("Karakter Hata Oranı (CER % — Düşük Daha İyi)", color="#F5EFE6", fontsize=11)
    ax1.set_xlabel("Epoch (0 = Fine-Tuning Öncesi Ham GitHub Modeli)", color="#D0C7B8")
    ax1.set_ylabel("CER (%)", color="#D0C7B8")
    ax1.legend(facecolor="#0E1B2B", edgecolor="#D4AF37", labelcolor="#F5EFE6", fontsize=9)

    # Panel 2: Exact Word Accuracy & Val Loss
    ax2.plot(epochs, exact_acc, "o-", color="#38BDF8", linewidth=2.2, label="Tam Kelime/Satır Doğruluğu (%)")
    ax2_twin = ax2.twinx()
    ax2_twin.plot(epochs, val_loss, "^:", color="#F87171", linewidth=1.8, label="Val CTC Loss")
    ax2_twin.tick_params(colors="#F87171")
    ax2_twin.set_ylabel("CTC Loss", color="#F87171")

    ax2.set_title("Tam Eşleşme Doğruluğu (%) & CTC Kaybı", color="#F5EFE6", fontsize=11)
    ax2.set_xlabel("Epoch", color="#D0C7B8")
    ax2.set_ylabel("Doğruluk (%)", color="#D0C7B8")
    lines1, labels1 = ax2.get_legend_handles_labels()
    lines2, labels2 = ax2_twin.get_legend_handles_labels()
    ax2.legend(lines1 + lines2, labels1 + labels2, facecolor="#0E1B2B", edgecolor="#D4AF37", labelcolor="#F5EFE6", fontsize=9)

    plt.tight_layout(rect=[0, 0, 1, 0.92])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def save_predictions_showcase(
    baseline_model: nn.Module,
    finetuned_model: nn.Module,
    test_ds: SQLiteHandwritingDataset,
    device: torch.device,
    out_path: str,
):
    """Test setinden 9 gerçek örnek üzerinde Önce vs Sonra karşılaştırma görseli üretir."""
    conn = sqlite3.connect(DB_PATH)
    rows = []
    for q in [
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset = 'treoa/turkic-ocr-hand' AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 3",
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset = 'T-H-E+MNIST Composed' AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 3",
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset IN ('Teklia/IAM-line', 'Turkish Camera/Paper Sim') ORDER BY RANDOM() LIMIT 3",
    ]:
        rows.extend(conn.execute(q).fetchall())
    conn.close()

    baseline_model.eval()
    finetuned_model.eval()

    fig, axes = plt.subplots(3, 3, figsize=(15, 7.5), facecolor="#0E1B2B")
    fig.suptitle(
        "Test Seti Karşılaştırması: Ham GitHub Modeli (Epoch 0) vs Fine-Tuned BengüCRNN",
        color="#D4AF37",
        fontsize=13,
        fontweight="bold",
        y=0.98,
    )

    for idx, ax in enumerate(axes.flat):
        ax.set_facecolor("#15263B")
        ax.set_xticks([])
        ax.set_yticks([])
        for sp in ax.spines.values():
            sp.set_color("#D4AF37")
            sp.set_alpha(0.35)
        if idx >= len(rows):
            continue
        _, src, gt, rel_p = rows[idx]
        im = Image.open(os.path.join(DATA_DIR, rel_p)).convert("L")
        ax.imshow(im, cmap="gray")

        x = pad_crnn_arrays([normalize_crnn_image(im, IMG_H, MAX_W)], IMG_H, max_w=MAX_W).to(device)
        with torch.no_grad():
            p0 = ctc_greedy_decode(baseline_model(x).argmax(dim=2)[0].cpu().tolist()).strip()
            p1 = ctc_greedy_decode(finetuned_model(x).argmax(dim=2)[0].cpu().tolist()).strip()

        gt_s = gt if len(gt) <= 24 else gt[:21] + "..."
        p0_s = p0 if len(p0) <= 24 else p0[:21] + "..."
        p1_s = p1 if len(p1) <= 24 else p1[:21] + "..."
        ok_color = "#4ADE80" if p1 == gt else "#FBBF24"
        ax.set_title(
            f"Gerçek: {gt_s}\nÖnce: {p0_s}  |  Sonra: {p1_s}",
            color=ok_color,
            fontsize=8.5,
            pad=4,
        )

    plt.tight_layout(rect=[0, 0, 1, 0.93])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def train():
    os.makedirs(REPORTS_DIR, exist_ok=True)
    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"
    print(f"Eğitim Cihazı: {device} (AMP: {use_amp})")

    train_ds = SQLiteHandwritingDataset(DB_PATH, "train", augment=True)
    val_ds = SQLiteHandwritingDataset(DB_PATH, "val", augment=False)
    test_ds = SQLiteHandwritingDataset(DB_PATH, "test", augment=False)
    print(f"Veri Seti (SQLite): Train={len(train_ds)} | Val={len(val_ds)} | Test={len(test_ds)}")

    num_workers = 0
    batch_size = 64 if device.type == "cuda" else 32
    train_loader = DataLoader(
        train_ds, batch_size=batch_size, shuffle=True, num_workers=num_workers,
        collate_fn=collate_crnn_batch, pin_memory=(device.type == "cuda"),
    )
    val_loader = DataLoader(
        val_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers,
        collate_fn=collate_crnn_batch, pin_memory=(device.type == "cuda"),
    )
    test_loader = DataLoader(
        test_ds, batch_size=batch_size, shuffle=False, num_workers=num_workers,
        collate_fn=collate_crnn_batch, pin_memory=(device.type == "cuda"),
    )

    model = load_pretrained_latin_g2(PRETRAINED_PATH).to(device)
    baseline_model = load_pretrained_latin_g2(PRETRAINED_PATH).to(device)
    criterion = nn.CTCLoss(blank=0, zero_infinity=True)

    # Epoch 0: Fine-tuning öncesi ham GitHub modeli değerlendirmesi
    print("\n--- Epoch 0: Fine-Tuning Öncesi Baz Performans Ölçülüyor ---")
    t0 = time.time()
    m0 = evaluate_model(model, val_loader, criterion, device)
    print(
        f"Epoch [0] (Ham latin_g2) | Val Loss: {m0['loss']:.4f} | "
        f"Genel CER: %{m0['cer']:.2f} | Türkçe Özel CER: %{m0['tr_cer']:.2f} | "
        f"Tam Eşleşme: %{m0['exact_acc']:.2f} ({time.time()-t0:.1f}s)"
    )

    history = [
        {
            "epoch": 0,
            "stage": "Pretrained Baseline (latin_g2)",
            "train_loss": None,
            "val_loss": m0["loss"],
            "val_cer": m0["cer"],
            "val_wer": m0["wer"],
            "val_exact_acc": m0["exact_acc"],
            "val_tr_cer": m0["tr_cer"],
            "val_tr_exact_acc": m0["tr_exact_acc"],
        }
    ]

    best_cer = m0["cer"]
    torch.save(model.state_dict(), BEST_WEIGHTS_PATH)

    total_epochs = 15 if device.type == "cuda" else 6
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    start_time = time.time()

    # Aşama 1 (Epoch 1-2): VGG alt katmanlarını dondur, BiLSTM + Prediction uyarlaması
    for p in model.FeatureExtraction.ConvNet[:10].parameters():
        p.requires_grad = False

    optimizer = optim.AdamW(
        [
            {"params": [p for p in model.FeatureExtraction.parameters() if p.requires_grad], "lr": 1.5e-4},
            {"params": model.SequenceModeling.parameters(), "lr": 3e-4},
            {"params": model.Prediction.parameters(), "lr": 6e-4},
        ],
        weight_decay=1e-4,
    )
    scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=total_epochs, eta_min=2e-5)

    for epoch in range(1, total_epochs + 1):
        # Aşama 2 (Epoch 3+): Tüm ağı aç (Full Fine-Tuning)
        if epoch == 3:
            print("\n--- Aşama 2: Tüm VGG + BiLSTM + Prediction Katmanları Açıldı (Full Fine-Tuning) ---")
            for p in model.FeatureExtraction.parameters():
                p.requires_grad = True
            optimizer = optim.AdamW(
                [
                    {"params": model.FeatureExtraction.parameters(), "lr": 1e-4},
                    {"params": model.SequenceModeling.parameters(), "lr": 2.5e-4},
                    {"params": model.Prediction.parameters(), "lr": 4e-4},
                ],
                weight_decay=1e-4,
            )
            scheduler = optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=max(1, total_epochs - 2), eta_min=1.5e-5
            )

        ep_t0 = time.time()
        model.train()
        running_loss = 0.0
        seen = 0

        for images, targets, target_lengths, _, _, _ in train_loader:
            images = images.to(device, non_blocking=True)
            targets = targets.to(device, non_blocking=True)
            target_lengths = target_lengths.to(device, non_blocking=True)

            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast("cuda", enabled=use_amp):
                logits = model(images)
                log_probs = logits.log_softmax(dim=2).permute(1, 0, 2)
                input_lengths = torch.full(
                    (images.size(0),), logits.size(1), dtype=torch.long, device=device
                )
                loss = criterion(log_probs, targets, input_lengths, target_lengths)

            if not torch.isfinite(loss):
                continue

            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            scaler.step(optimizer)
            scaler.update()

            running_loss += loss.item() * images.size(0)
            seen += images.size(0)

        scheduler.step()
        train_loss = running_loss / max(1, seen)
        val_m = evaluate_model(model, val_loader, criterion, device)

        stage_name = "Head+BiLSTM Warmup" if epoch < 3 else "Full Fine-Tuning"
        print(
            f"Epoch [{epoch}/{total_epochs}] ({stage_name}) | "
            f"Train Loss: {train_loss:.4f} | Val Loss: {val_m['loss']:.4f} | "
            f"Genel CER: %{val_m['cer']:.2f} | Türkçe CER: %{val_m['tr_cer']:.2f} | "
            f"Tam Eşleşme: %{val_m['exact_acc']:.2f} ({time.time()-ep_t0:.1f}s)"
        )

        history.append(
            {
                "epoch": epoch,
                "stage": stage_name,
                "train_loss": round(train_loss, 4),
                "val_loss": val_m["loss"],
                "val_cer": val_m["cer"],
                "val_wer": val_m["wer"],
                "val_exact_acc": val_m["exact_acc"],
                "val_tr_cer": val_m["tr_cer"],
                "val_tr_exact_acc": val_m["tr_exact_acc"],
            }
        )

        if val_m["cer"] < best_cer:
            best_cer = val_m["cer"]
            torch.save(model.state_dict(), BEST_WEIGHTS_PATH)
            print(f"   -> Yeni en iyi model kaydedildi (Val CER: %{best_cer:.2f})")

    total_sec = time.time() - start_time
    print(f"\nEğitim Tamamlandı! Toplam Süre: {total_sec:.1f} sn | En İyi Val CER: %{best_cer:.2f}")

    # En iyi modeli yükleyip Test Seti üzerinde final değerlendirme yap
    model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location=device, weights_only=True))
    test_baseline = evaluate_model(baseline_model, test_loader, criterion, device)
    test_finetuned = evaluate_model(model, test_loader, criterion, device)

    print("\n=== FİNAL TEST SETİ KARŞILAŞTIRMASI ===")
    print(f"Önce (Ham latin_g2)     -> CER: %{test_baseline['cer']:.2f} | Türkçe CER: %{test_baseline['tr_cer']:.2f} | Tam Doğruluk: %{test_baseline['exact_acc']:.2f}")
    print(f"Sonra (BengüCRNN Fine)  -> CER: %{test_finetuned['cer']:.2f} | Türkçe CER: %{test_finetuned['tr_cer']:.2f} | Tam Doğruluk: %{test_finetuned['exact_acc']:.2f}")
    print("Kaynak Bazlı Test Başarımı:", json.dumps(test_finetuned["source_metrics"], ensure_ascii=False, indent=2))

    report_payload = {
        "base_model": {
            "name": "EasyOCR latin_g2 (Gen2 CRNN)",
            "repo": "https://github.com/JaidedAI/EasyOCR",
            "weights_url": "https://github.com/JaidedAI/EasyOCR/releases/download/v1.3/latin_g2.zip",
            "architecture": "VGGFeatureExtractor (256ch) + 2x BidirectionalLSTM (256h) + Linear CTC",
            "parameters": sum(p.numel() for p in model.parameters()),
        },
        "training_config": {
            "device": str(device),
            "gpu_name": torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU",
            "epochs": total_epochs,
            "batch_size": batch_size,
            "duration_seconds": round(total_sec, 1),
            "train_samples": len(train_ds),
            "val_samples": len(val_ds),
            "test_samples": len(test_ds),
        },
        "test_comparison": {
            "before_finetuning": {k: v for k, v in test_baseline.items() if k != "showcase"},
            "after_finetuning": {k: v for k, v in test_finetuned.items() if k != "showcase"},
        },
        "history": history,
    }

    for out_json in [
        os.path.join(REPORTS_DIR, "training_history.json"),
        os.path.join(PUBLIC_MODEL_DIR, "training_history.json"),
    ]:
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(report_payload, f, ensure_ascii=False, indent=2)

    save_training_plots(history, os.path.join(PUBLIC_MODEL_DIR, "training_curves.png"))
    save_training_plots(history, os.path.join(REPORTS_DIR, "training_curves.png"))
    save_predictions_showcase(
        baseline_model, model, test_ds, device, os.path.join(PUBLIC_MODEL_DIR, "predictions_showcase.png")
    )
    print("Eğitim raporları ve grafikler kaydedildi!")


if __name__ == "__main__":
    train()
