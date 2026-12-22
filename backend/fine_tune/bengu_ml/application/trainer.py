"""
===============================================================================
Bengü Taş (Arşiv / Pasif Fine-Tune Klasörü) — Transfer Learning Eğitim Motoru
-------------------------------------------------------------------------------
Not: Pasif karşılaştırma arşividir; canlı uygulamadaki model backend/my_model/
içindeki sıfırdan eğitim motoruyla üretilmiştir.
===============================================================================
"""

from collections import defaultdict
import json
import os
import random
import time

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, Dataset

from bengu_ml.config import (
    BEST_WEIGHTS_PATH,
    DATA_DIR,
    DB_PATH,
    IMG_H,
    MAX_W,
    PRETRAINED_PATH,
    PUBLIC_MODEL_DIR,
    REPORTS_DIR,
    SEED,
    TURKISH_VOCAB,
)
from bengu_ml.domain.crnn import (
    ctc_greedy_decode,
    levenshtein_distance,
    load_pretrained_latin_g2,
    normalize_crnn_image,
    pad_crnn_arrays,
)
from bengu_ml.infrastructure.database import fetch_split_records
from bengu_ml.infrastructure.reporting import save_predictions_showcase, save_training_plots

CHAR_TO_IDX = {ch: idx for idx, ch in enumerate(TURKISH_VOCAB)}


class SQLiteHandwritingDataset(Dataset):
    """Veritabanı deposundan okuduğu el yazısı görsellerini isteğe bağlı veri artırmayla sunar."""

    def __init__(self, db_path: str = DB_PATH, split: str = "train", augment: bool = False):
        self.augment = augment
        self.records = fetch_split_records(db_path, split)

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, idx: int):
        _, source, label, rel_path, has_tr = self.records[idx]
        img = Image.open(os.path.join(DATA_DIR, rel_path)).convert("L")

        if self.augment:
            if random.random() < 0.35:
                bg_fill = int(np.median(np.array(img)))
                img = img.rotate(random.uniform(-3.5, 3.5), resample=Image.Resampling.BILINEAR, expand=False, fillcolor=bg_fill)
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
    norm_arrays, labels, sources, has_tr_list = [], [], [], []
    for img, label, source, has_tr in batch:
        norm_arrays.append(normalize_crnn_image(img, IMG_H, MAX_W))
        labels.append(label)
        sources.append(source)
        has_tr_list.append(has_tr)

    images = pad_crnn_arrays(norm_arrays, IMG_H, max_w=MAX_W)
    encoded_targets, target_lengths = [], []
    for lbl in labels:
        seq = [CHAR_TO_IDX[ch] for ch in lbl if ch in CHAR_TO_IDX] or [CHAR_TO_IDX[" "]]
        encoded_targets.extend(seq)
        target_lengths.append(len(seq))

    return (
        images,
        torch.tensor(encoded_targets, dtype=torch.long),
        torch.tensor(target_lengths, dtype=torch.long),
        labels,
        sources,
        has_tr_list,
    )


@torch.no_grad()
def evaluate_model(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device) -> dict:
    model.eval()
    total_loss = total_samples = total_chars = total_char_edits = 0
    total_words = total_word_edits = exact_matches = tr_chars = tr_edits = tr_exact = tr_count = 0
    by_source = defaultdict(lambda: {"chars": 0, "edits": 0, "exact": 0, "count": 0})

    for images, targets, target_lengths, labels, sources, has_tr_list in loader:
        images = images.to(device, non_blocking=True)
        targets = targets.to(device, non_blocking=True)
        target_lengths = target_lengths.to(device, non_blocking=True)

        logits = model(images)
        log_probs = logits.log_softmax(dim=2).permute(1, 0, 2)
        input_lengths = torch.full((images.size(0),), logits.size(1), dtype=torch.long, device=device)

        loss = criterion(log_probs, targets, input_lengths, target_lengths)
        if torch.isfinite(loss):
            total_loss += loss.item() * images.size(0)
        total_samples += images.size(0)

        for i, seq in enumerate(logits.argmax(dim=2).cpu().tolist()):
            pred = ctc_greedy_decode(seq).strip()
            gt = labels[i].strip()
            src = sources[i]
            is_tr = bool(has_tr_list[i])

            ed = levenshtein_distance(pred, gt)
            total_char_edits += ed
            total_chars += max(1, len(gt))
            if pred == gt:
                exact_matches += 1

            total_word_edits += levenshtein_distance(pred.split(), gt.split())
            total_words += max(1, len(gt.split()))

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

    return {
        "loss": round(total_loss / max(1, total_samples), 4),
        "cer": round((total_char_edits / max(1, total_chars)) * 100.0, 2),
        "wer": round((total_word_edits / max(1, total_words)) * 100.0, 2),
        "exact_acc": round((exact_matches / max(1, total_samples)) * 100.0, 2),
        "tr_cer": round((tr_edits / max(1, tr_chars)) * 100.0, 2),
        "tr_exact_acc": round((tr_exact / max(1, tr_count)) * 100.0, 2),
        "source_metrics": {
            src: {
                "count": st["count"],
                "cer": round((st["edits"] / max(1, st["chars"])) * 100.0, 2),
                "exact_acc": round((st["exact"] / max(1, st["count"])) * 100.0, 2),
            }
            for src, st in by_source.items()
        },
    }


def run_training() -> None:
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    os.makedirs(REPORTS_DIR, exist_ok=True)
    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"
    print(f"Eğitim Cihazı: {device} (AMP: {use_amp})")

    train_ds = SQLiteHandwritingDataset(DB_PATH, "train", augment=True)
    val_ds = SQLiteHandwritingDataset(DB_PATH, "val", augment=False)
    test_ds = SQLiteHandwritingDataset(DB_PATH, "test", augment=False)
    print(f"Veri Seti (SQLite): Train={len(train_ds)} | Val={len(val_ds)} | Test={len(test_ds)}")

    batch_size = 64 if device.type == "cuda" else 32
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, collate_fn=collate_crnn_batch, pin_memory=use_amp)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, collate_fn=collate_crnn_batch, pin_memory=use_amp)
    test_loader = DataLoader(test_ds, batch_size=batch_size, shuffle=False, collate_fn=collate_crnn_batch, pin_memory=use_amp)

    model = load_pretrained_latin_g2(PRETRAINED_PATH).to(device)
    baseline_model = load_pretrained_latin_g2(PRETRAINED_PATH).to(device)
    criterion = nn.CTCLoss(blank=0, zero_infinity=True)

    m0 = evaluate_model(model, val_loader, criterion, device)
    history = [
        {
            "epoch": 0, "stage": "Pretrained Baseline (latin_g2)", "train_loss": None,
            "val_loss": m0["loss"], "val_cer": m0["cer"], "val_wer": m0["wer"],
            "val_exact_acc": m0["exact_acc"], "val_tr_cer": m0["tr_cer"], "val_tr_exact_acc": m0["tr_exact_acc"],
        }
    ]
    best_cer = m0["cer"]
    torch.save(model.state_dict(), BEST_WEIGHTS_PATH)

    total_epochs = 15 if device.type == "cuda" else 6
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    start_time = time.time()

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
        if epoch == 3:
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
            scheduler = optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, total_epochs - 2), eta_min=1.5e-5)

        model.train()
        running_loss = seen = 0
        for images, targets, target_lengths, _, _, _ in train_loader:
            images, targets, target_lengths = images.to(device, non_blocking=True), targets.to(device, non_blocking=True), target_lengths.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast("cuda", enabled=use_amp):
                logits = model(images)
                loss = criterion(logits.log_softmax(dim=2).permute(1, 0, 2), targets, torch.full((images.size(0),), logits.size(1), dtype=torch.long, device=device), target_lengths)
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
        val_m = evaluate_model(model, val_loader, criterion, device)
        stage_name = "Head+BiLSTM Warmup" if epoch < 3 else "Full Fine-Tuning"
        history.append(
            {
                "epoch": epoch, "stage": stage_name, "train_loss": round(running_loss / max(1, seen), 4),
                "val_loss": val_m["loss"], "val_cer": val_m["cer"], "val_wer": val_m["wer"],
                "val_exact_acc": val_m["exact_acc"], "val_tr_cer": val_m["tr_cer"], "val_tr_exact_acc": val_m["tr_exact_acc"],
            }
        )
        if val_m["cer"] < best_cer:
            best_cer = val_m["cer"]
            torch.save(model.state_dict(), BEST_WEIGHTS_PATH)

    total_sec = time.time() - start_time
    model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location=device, weights_only=True))
    test_baseline = evaluate_model(baseline_model, test_loader, criterion, device)
    test_finetuned = evaluate_model(model, test_loader, criterion, device)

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
            "epochs": total_epochs, "batch_size": batch_size, "duration_seconds": round(total_sec, 1),
            "train_samples": len(train_ds), "val_samples": len(val_ds), "test_samples": len(test_ds),
        },
        "test_comparison": {"before_finetuning": test_baseline, "after_finetuning": test_finetuned},
        "history": history,
    }
    for out_json in (os.path.join(REPORTS_DIR, "training_history.json"), os.path.join(PUBLIC_MODEL_DIR, "training_history.json")):
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(report_payload, f, ensure_ascii=False, indent=2)

    save_training_plots(history, os.path.join(PUBLIC_MODEL_DIR, "training_curves.png"))
    save_training_plots(history, os.path.join(REPORTS_DIR, "training_curves.png"))
    save_predictions_showcase(baseline_model, model, device, os.path.join(PUBLIC_MODEL_DIR, "predictions_showcase.png"))
