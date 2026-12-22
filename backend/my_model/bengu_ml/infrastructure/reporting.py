"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — Eğitim & Tahmin Grafik Üreticisi
-------------------------------------------------------------------------------
Görevi: Eğitim/doğrulama kayıp-CER grafiklerini (training_curves.png) ve
rastgele başlangıç (Epoch 0) ile eğitilmiş model tahminlerini karşılaştıran
örnek galerisini (predictions_showcase.png) otomatik olarak oluşturur.
===============================================================================
"""

import os
import sqlite3

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from PIL import Image
import torch
import torch.nn as nn

from bengu_ml.config import DATA_DIR, DB_PATH, IMG_H, MAX_W, PUBLIC_MODEL_DIR
from bengu_ml.domain.crnn import ctc_greedy_decode, normalize_crnn_image, pad_crnn_arrays
from bengu_ml.infrastructure.database import fetch_showcase_test_samples


def _style_dark_axis(ax) -> None:
    ax.set_facecolor("#15263B")
    ax.set_xticks([])
    ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_color("#D4AF37")
        sp.set_alpha(0.35)


def save_contact_sheet(conn: sqlite3.Connection, query: str, title: str, out_path: str, rows=4, cols=3) -> None:
    items = conn.execute(query).fetchall()
    fig, axes = plt.subplots(rows, cols, figsize=(15, 7.5), facecolor="#0E1B2B")
    fig.suptitle(title, color="#D4AF37", fontsize=14, fontweight="bold", y=0.98)

    for idx, ax in enumerate(axes.flat):
        _style_dark_axis(ax)
        if idx < len(items):
            rel_p, label, src = items[idx]
            full_p = os.path.join(DATA_DIR, rel_p)
            if os.path.exists(full_p):
                ax.imshow(Image.open(full_p).convert("L"), cmap="gray")
            short_lbl = label if len(label) <= 28 else label[:25] + "..."
            ax.set_title(f'"{short_lbl}"\n[{src}]', color="#F5EFE6", fontsize=9, pad=4)

    plt.tight_layout(rect=[0, 0, 1, 0.94])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def save_char_sheet(conn: sqlite3.Connection, out_path: str) -> None:
    target_chars = ["Ç", "Ğ", "İ", "Ö", "Ş", "Ü", "ç", "ğ", "ı", "ö", "ş", "ü", "A", "B", "K", "T", "3", "7"]
    fig, axes = plt.subplots(3, 6, figsize=(12, 6), facecolor="#0E1B2B")
    fig.suptitle(
        "Ham İnsan El Yazısı Karakter Örnekleri (T-H-E Dataset: 200 Katılımcı + MNIST)",
        color="#D4AF37",
        fontsize=13,
        fontweight="bold",
        y=0.98,
    )
    for idx, ax in enumerate(axes.flat):
        _style_dark_axis(ax)
        if idx < len(target_chars):
            ch = target_chars[idx]
            row = conn.execute(
                "SELECT image_path, source_dataset FROM char_samples WHERE char_label = ? ORDER BY RANDOM() LIMIT 1",
                (ch,),
            ).fetchone()
            if row and os.path.exists(os.path.join(DATA_DIR, row[0])):
                ax.imshow(Image.open(os.path.join(DATA_DIR, row[0])).convert("L"), cmap="gray")
                src_short = "MNIST" if "MNIST" in row[1] else "T-H-E"
                ax.set_title(f"'{ch}' ({src_short})", color="#F5EFE6", fontsize=10, pad=3)

    plt.tight_layout(rect=[0, 0, 1, 0.92])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def export_dataset_previews(conn: sqlite3.Connection) -> None:
    """Veri seti önizleme galerilerini public/model/ içine kaydeder."""
    save_contact_sheet(
        conn,
        query="SELECT image_path, text_label, source_dataset FROM samples WHERE source_dataset IN ('Teklia/IAM-line', 'Teklia/RIMES-2011-line', 'emredeveloper/turkish-ocr') ORDER BY RANDOM() LIMIT 12",
        title="Veri Seti Örnekleri — Gerçek İnsan El Yazısı (IAM, RIMES & Turkish-OCR)",
        out_path=os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_real.png"),
    )
    save_contact_sheet(
        conn,
        query="SELECT image_path, text_label, source_dataset FROM samples WHERE source_dataset IN ('treoa/turkic-ocr-hand', 'T-H-E+MNIST Composed', 'Turkish Camera/Paper Sim') AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 12",
        title="Veri Seti Örnekleri — Türkçe Özel Karakterli El Yazısı (Ç, Ğ, İ, Ö, Ş, Ü)",
        out_path=os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_turkish.png"),
    )
    save_char_sheet(conn, os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_chars.png"))


def save_training_plots(history: list[dict], out_path: str) -> None:
    epochs = [h["epoch"] for h in history]
    val_loss = [h["val_loss"] for h in history]
    val_cer = [h["val_cer"] for h in history]
    tr_cer = [h["val_tr_cer"] for h in history]
    exact_acc = [h["val_exact_acc"] for h in history]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5.2), facecolor="#0E1B2B")
    fig.suptitle(
        "BengüCRNN %100 Sıfırdan Eğitim (From-Scratch — Rastgele Ağırlıklarla Başlangıç)",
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

    ax1.plot(epochs, val_cer, "o-", color="#E8B931", linewidth=2.2, label="Genel Val CER (%)")
    ax1.plot(epochs, tr_cer, "s--", color="#4ADE80", linewidth=2.0, label="Türkçe Özel (Ç,Ğ,İ,Ö,Ş,Ü) CER (%)")
    ax1.set_title("Karakter Hata Oranı (CER % — Düşük Daha İyi)", color="#F5EFE6", fontsize=11)
    ax1.set_xlabel("Epoch (0 = Rastgele Başlangıç Ağırlıkları)", color="#D0C7B8")
    ax1.set_ylabel("CER (%)", color="#D0C7B8")
    ax1.legend(facecolor="#0E1B2B", edgecolor="#D4AF37", labelcolor="#F5EFE6", fontsize=9)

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
    device: torch.device,
    out_path: str,
) -> None:
    """Test setinden 9 gerçek örnek üzerinde Önce vs Sonra karşılaştırma görseli üretir."""
    rows = fetch_showcase_test_samples(DB_PATH)
    baseline_model.eval()
    finetuned_model.eval()

    fig, axes = plt.subplots(3, 3, figsize=(15, 7.5), facecolor="#0E1B2B")
    fig.suptitle(
        "Test Seti Karşılaştırması: Epoch 0 (Rastgele) vs Sıfırdan Eğitilmiş BengüCRNN",
        color="#D4AF37",
        fontsize=13,
        fontweight="bold",
        y=0.98,
    )

    for idx, ax in enumerate(axes.flat):
        _style_dark_axis(ax)
        if idx >= len(rows):
            continue
        _, _, gt, rel_p = rows[idx]
        im = Image.open(os.path.join(DATA_DIR, rel_p)).convert("L")
        ax.imshow(im, cmap="gray")

        x = pad_crnn_arrays([normalize_crnn_image(im, IMG_H, MAX_W)], IMG_H, max_w=MAX_W).to(device)
        with torch.no_grad():
            p0 = ctc_greedy_decode(baseline_model(x).argmax(dim=2)[0].cpu().tolist()).strip()
            p1 = ctc_greedy_decode(finetuned_model(x).argmax(dim=2)[0].cpu().tolist()).strip()

        gt_s = gt if len(gt) <= 24 else gt[:21] + "..."
        p0_s = p0 if len(p0) <= 24 else p0[:21] + "..."
        p1_s = p1 if len(p1) <= 24 else p1[:21] + "..."
        ax.set_title(
            f"Gerçek: {gt_s}\nÖnce: {p0_s}  |  Sonra: {p1_s}",
            color="#4ADE80" if p1 == gt else "#FBBF24",
            fontsize=8.5,
            pad=4,
        )

    plt.tight_layout(rect=[0, 0, 1, 0.93])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)
