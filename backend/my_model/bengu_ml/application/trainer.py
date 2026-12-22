"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — Sıfırdan Eğitim & Test Motoru (Application)
-------------------------------------------------------------------------------
Görevi: Apple M5 GPU (MPS), CUDA veya CPU üzerinde AdamW + OneCycleLR/Cosine
çizelgesiyle CTC kaybını optimize eder; gerçek kamera veri artırmaları (±6,5°
eğim, gölge, bulanıklık, gürültü) uygular, bağımsız test setinde CER/WER/Exact
ölçer ve training_history.json dosyasını üretir.
===============================================================================
"""

from collections import defaultdict
import json
import os
import platform
import random
import subprocess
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
    LOCAL_MODEL_DIR,
    MAX_W,
    PUBLIC_MODEL_DIR,
    REPORTS_DIR,
    SEED,
    TURKISH_VOCAB,
)
from bengu_ml.domain.crnn import (
    create_scratch_model,
    ctc_greedy_decode,
    levenshtein_distance,
    normalize_crnn_image,
    pad_crnn_arrays,
)
from bengu_ml.infrastructure.database import fetch_split_records
from bengu_ml.infrastructure.reporting import save_predictions_showcase, save_training_plots

CHAR_TO_IDX = {ch: idx for idx, ch in enumerate(TURKISH_VOCAB)}


def detect_device_and_name() -> tuple[torch.device, str]:
    if torch.cuda.is_available():
        return torch.device("cuda"), torch.cuda.get_device_name(0)
    if torch.backends.mps.is_available():
        chip = "Apple Silicon GPU (MPS)"
        try:
            out = subprocess.check_output(["sysctl", "-n", "machdep.cpu.brand_string"], text=True).strip()
            if out:
                chip = f"{out} GPU (MPS)"
        except Exception:
            pass
        return torch.device("mps"), chip
    return torch.device("cpu"), f"CPU ({platform.processor() or 'Generic'})"


class SQLiteHandwritingDataset(Dataset):
    """Veritabanı deposundan okuduğu el yazısı görsellerini güçlü veri artırmayla sunar."""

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
                img = img.rotate(
                    random.uniform(-4.5, 4.5),
                    resample=Image.Resampling.BILINEAR,
                    expand=False,
                    fillcolor=bg_fill,
                )
            if random.random() < 0.25:
                bg_fill = int(np.median(np.array(img)))
                m = random.uniform(-0.10, 0.10)
                img = img.transform(
                    img.size,
                    Image.Transform.AFFINE,
                    (1, m, 0, 0, 1, 0),
                    resample=Image.Resampling.BILINEAR,
                    fillcolor=bg_fill,
                )
            if random.random() < 0.25:
                img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.25, 0.75)))
            if random.random() < 0.50:
                img = ImageEnhance.Contrast(img).enhance(random.uniform(0.70, 1.35))
            if random.random() < 0.50:
                img = ImageEnhance.Brightness(img).enhance(random.uniform(0.80, 1.18))
            if random.random() < 0.30:
                arr = np.array(img, dtype=np.float32) + np.random.normal(
                    0, random.uniform(1.5, 4.5), (img.height, img.width)
                )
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


def compute_ctc_loss(
    criterion: nn.Module,
    logits: torch.Tensor,
    targets: torch.Tensor,
    target_lengths: torch.Tensor,
    device: torch.device,
) -> torch.Tensor:
    """MPS cihazında CTCLoss'u sayısal olarak güvenli CPU çekirdeğinde hesaplar, gradyanı MPS'ye geri iletir."""
    log_probs = logits.log_softmax(dim=2).permute(1, 0, 2)
    input_lengths = torch.full((logits.size(0),), logits.size(1), dtype=torch.long)
    if device.type == "mps":
        return criterion(log_probs.cpu(), targets.cpu(), input_lengths, target_lengths.cpu()).to(device)
    return criterion(log_probs, targets.to(device), input_lengths.to(device), target_lengths.to(device))


@torch.no_grad()
def evaluate_model(model: nn.Module, loader: DataLoader, criterion: nn.Module, device: torch.device) -> dict:
    model.eval()
    total_loss = total_samples = total_chars = total_char_edits = 0
    total_words = total_word_edits = exact_matches = tr_chars = tr_edits = tr_exact = tr_count = 0
    by_source = defaultdict(lambda: {"chars": 0, "edits": 0, "exact": 0, "count": 0})

    for images, targets, target_lengths, labels, sources, has_tr_list in loader:
        images = images.to(device, non_blocking=True)
        logits = model(images)
        loss = compute_ctc_loss(criterion, logits, targets, target_lengths, device)
        if torch.isfinite(loss):
            total_loss += float(loss.item()) * images.size(0)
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
    os.makedirs(LOCAL_MODEL_DIR, exist_ok=True)

    device, gpu_name = detect_device_and_name()
    use_cuda_amp = device.type == "cuda"
    print(f"Eğitim Cihazı: {device} ({gpu_name})")

    train_ds = SQLiteHandwritingDataset(DB_PATH, "train", augment=True)
    val_ds = SQLiteHandwritingDataset(DB_PATH, "val", augment=False)
    test_ds = SQLiteHandwritingDataset(DB_PATH, "test", augment=False)
    print(f"Veri Seti (SQLite): Train={len(train_ds)} | Val={len(val_ds)} | Test={len(test_ds)}")

    batch_size = int(os.environ.get("BATCH_SIZE", "64"))
    total_epochs = int(os.environ.get("EPOCHS", "18"))
    resume_flag = os.environ.get("RESUME", "0") == "1"
    start_epoch = int(os.environ.get("START_EPOCH", "1"))
    num_workers = 0 if device.type == "mps" else 2

    train_loader = DataLoader(
        train_ds, batch_size=batch_size, shuffle=True, collate_fn=collate_crnn_batch, num_workers=num_workers
    )
    val_loader = DataLoader(
        val_ds, batch_size=batch_size, shuffle=False, collate_fn=collate_crnn_batch, num_workers=num_workers
    )
    test_loader = DataLoader(
        test_ds, batch_size=batch_size, shuffle=False, collate_fn=collate_crnn_batch, num_workers=num_workers
    )

    model = create_scratch_model().to(device)
    # Epoch 0 rastgele başlangıç referansı (karşılaştırma için)
    baseline_model = create_scratch_model().to(device)
    baseline_model.load_state_dict(model.state_dict())

    criterion = nn.CTCLoss(blank=0, zero_infinity=True)

    prior_history_path = os.path.join(REPORTS_DIR, "prior_history.json")
    if resume_flag and os.path.exists(BEST_WEIGHTS_PATH):
        model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location=device, weights_only=True))
        if os.path.exists(prior_history_path):
            with open(prior_history_path, "r", encoding="utf-8") as f:
                history = json.load(f)
        else:
            history = []
        m_curr = evaluate_model(model, val_loader, criterion, device)
        best_cer = m_curr["cer"]
        print(f"🔄 Kayıtlı sıfırdan ağırlık yüklendi ({BEST_WEIGHTS_PATH}), mevcut Val CER={best_cer:.2f}% (tr_cer={m_curr['tr_cer']:.2f}%). Epoch {start_epoch}->{total_epochs} devam ediyor...", flush=True)
        rem_epochs = max(1, total_epochs - start_epoch + 1)
        optimizer = optim.AdamW(model.parameters(), lr=8e-4, weight_decay=1e-4)
        scheduler = optim.lr_scheduler.CosineAnnealingLR(
            optimizer,
            T_max=rem_epochs * max(1, len(train_loader)),
            eta_min=2e-5,
        )
    else:
        start_epoch = 1
        m0 = evaluate_model(model, val_loader, criterion, device)
        print(f"[Epoch 00/{total_epochs}] Rastgele Başlangıç | val_loss={m0['loss']:.4f} | val_cer={m0['cer']:.2f}% | tr_cer={m0['tr_cer']:.2f}%", flush=True)

        history = [
            {
                "epoch": 0,
                "stage": "Rastgele Başlangıç (From Scratch)",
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

        optimizer = optim.AdamW(model.parameters(), lr=1.5e-3, weight_decay=1e-4)
        scheduler = optim.lr_scheduler.OneCycleLR(
            optimizer,
            max_lr=2.2e-3,
            epochs=total_epochs,
            steps_per_epoch=max(1, len(train_loader)),
            pct_start=0.15,
            anneal_strategy="cos",
        )

    scaler = torch.amp.GradScaler("cuda", enabled=use_cuda_amp)
    start_time = time.time()

    for epoch in range(start_epoch, total_epochs + 1):
        ep_t0 = time.time()
        model.train()
        running_loss = 0.0
        seen = 0

        for images, targets, target_lengths, _, _, _ in train_loader:
            images = images.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)

            if use_cuda_amp:
                with torch.amp.autocast("cuda", enabled=True):
                    logits = model(images)
                    loss = compute_ctc_loss(criterion, logits, targets, target_lengths, device)
                if not torch.isfinite(loss):
                    continue
                scaler.scale(loss).backward()
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
                scaler.step(optimizer)
                scaler.update()
            else:
                logits = model(images)
                loss = compute_ctc_loss(criterion, logits, targets, target_lengths, device)
                if not torch.isfinite(loss):
                    continue
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
                optimizer.step()

            scheduler.step()
            running_loss += float(loss.item()) * images.size(0)
            seen += images.size(0)

        train_loss = round(running_loss / max(1, seen), 4)
        val_m = evaluate_model(model, val_loader, criterion, device)
        stage_name = "Sıfırdan Isınma (OneCycle Warmup)" if epoch <= max(2, int(total_epochs * 0.15)) else "Sıfırdan Tam Eğitim (From Scratch)"

        history.append(
            {
                "epoch": epoch,
                "stage": stage_name,
                "train_loss": train_loss,
                "val_loss": val_m["loss"],
                "val_cer": val_m["cer"],
                "val_wer": val_m["wer"],
                "val_exact_acc": val_m["exact_acc"],
                "val_tr_cer": val_m["tr_cer"],
                "val_tr_exact_acc": val_m["tr_exact_acc"],
            }
        )
        ep_sec = time.time() - ep_t0
        improved = ""
        if val_m["cer"] < best_cer:
            best_cer = val_m["cer"]
            torch.save(model.state_dict(), BEST_WEIGHTS_PATH)
            improved = " ★ BEST"
        print(
            f"[Epoch {epoch:02d}/{total_epochs}] {ep_sec:5.1f}s | train_loss={train_loss:.4f} | "
            f"val_loss={val_m['loss']:.4f} | val_cer={val_m['cer']:.2f}% | tr_cer={val_m['tr_cer']:.2f}% | "
            f"exact={val_m['exact_acc']:.2f}%{improved}",
            flush=True,
        )

    total_sec = time.time() - start_time
    model.load_state_dict(torch.load(BEST_WEIGHTS_PATH, map_location=device, weights_only=True))
    test_baseline = evaluate_model(baseline_model, test_loader, criterion, device)
    test_trained = evaluate_model(model, test_loader, criterion, device)

    print(
        f"\n✅ Sıfırdan Eğitim Tamamlandı ({total_sec:.1f}s) | "
        f"Test CER: {test_trained['cer']:.2f}% | Türkçe CER: {test_trained['tr_cer']:.2f}% | "
        f"Tam Eşleşme: {test_trained['exact_acc']:.2f}%",
        flush=True,
    )

    report_payload = {
        "base_model": {
            "name": "BengüCRNN (Sıfırdan Eğitim — From Scratch)",
            "repo": "https://github.com/merenaydin23/bengu-tas",
            "weights_url": "Rastgele Kaiming/Orthogonal Başlangıç (Ön-eğitimli ağırlık yok)",
            "architecture": "BatchNorm-VGGFeatureExtractor (256ch) + 2x BidirectionalLSTM (256h) + Linear CTC",
            "parameters": sum(p.numel() for p in model.parameters()),
        },
        "training_config": {
            "device": str(device),
            "gpu_name": gpu_name,
            "epochs": total_epochs,
            "batch_size": batch_size,
            "duration_seconds": round(total_sec, 1),
            "train_samples": len(train_ds),
            "val_samples": len(val_ds),
            "test_samples": len(test_ds),
        },
        "test_comparison": {
            "before_finetuning": test_baseline,
            "after_finetuning": test_trained,
        },
        "history": history,
    }
    for out_json in (
        os.path.join(REPORTS_DIR, "training_history.json"),
        os.path.join(PUBLIC_MODEL_DIR, "training_history.json"),
        os.path.join(LOCAL_MODEL_DIR, "training_history.json"),
    ):
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(report_payload, f, ensure_ascii=False, indent=2)

    save_training_plots(history, os.path.join(PUBLIC_MODEL_DIR, "training_curves.png"))
    save_training_plots(history, os.path.join(REPORTS_DIR, "training_curves.png"))
    save_predictions_showcase(baseline_model, model, device, os.path.join(PUBLIC_MODEL_DIR, "predictions_showcase.png"))
