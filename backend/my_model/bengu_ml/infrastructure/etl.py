"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — Çok Kaynaklı Veri ETL & Artırma Motoru
-------------------------------------------------------------------------------
Görevi: IAM, RIMES, treoa (47 Türkçe el yazısı stili), T-H-E+MNIST (200 gerçek
katılımcı harfleri) ve 24 Türkçe el yazısı fontlu kamera/kâğıt simülasyonundan
etiketli gri tonlamalı el yazısı görüntülerini üretip SQLite'a kaydeder.
===============================================================================
"""

from collections import defaultdict
from datetime import datetime, timezone
import io
import json
import os
import random
import sqlite3
import urllib.request

import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from torchvision import datasets

from bengu_ml.config import (
    DATA_DIR,
    IMG_DIR,
    RAW_DIR,
    SEED,
    THE_LABEL_MAP,
    TURKISH_CHARACTERS,
    TURKISH_SPECIAL,
    TURKISH_VOCAB_WORDS,
)
from bengu_ml.infrastructure.database import insert_char_samples, insert_sample_rows

ALLOWED_CHARS = set(TURKISH_CHARACTERS)
DESCENDERS = set("gğjpqyçş")
TALL_LOWER = set("bdfhklti")


def is_valid_label(text: str) -> bool:
    return bool(text) and 1 <= len(text) <= 52 and all(ch in ALLOWED_CHARS for ch in text)


def has_tr_char(text: str) -> int:
    return 1 if any(ch in TURKISH_SPECIAL for ch in text) else 0


def save_line_image_from_bytes(img_field, rel_path: str, max_h: int = 96) -> tuple[int, int] | None:
    """Parquet görüntü alanını gri tonlamalı PNG olarak kaydeder ve (w, h) döner."""
    img_bytes = img_field["bytes"] if isinstance(img_field, dict) else img_field
    im = Image.open(io.BytesIO(img_bytes)).convert("L")
    w, h = im.size
    if w < 24 or h < 16:
        return None
    if h > max_h:
        new_w = max(24, int(round(w * (float(max_h) / h))))
        im = im.resize((new_w, max_h), Image.Resampling.LANCZOS)
        w, h = im.size
    im.save(os.path.join(DATA_DIR, rel_path))
    return w, h


def _download_file(url: str, dst: str) -> bool:
    if os.path.exists(dst) and os.path.getsize(dst) > 1000:
        return True
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".part"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as resp, open(tmp, "wb") as out:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                out.write(chunk)
        os.replace(tmp, dst)
        return True
    except Exception as exc:
        print(f"[Uyarı] İndirme atlandı ({url}): {exc}", flush=True)
        if os.path.exists(tmp):
            os.remove(tmp)
        return False


def _hf_parquet_urls(repo: str) -> dict:
    req = urllib.request.Request(
        f"https://huggingface.co/api/datasets/{repo}/parquet",
        headers={"User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_raw_datasets() -> None:
    """Eksik ham veri setlerini HuggingFace ve GitHub üzerinden otomatik indirir."""
    os.makedirs(RAW_DIR, exist_ok=True)
    print("📥 Ham veri setleri kontrol ediliyor / indiriliyor...", flush=True)

    # 1. T-H-E Dataset (bartosgaye/thedataset)
    for gh_name, local_name in [("version6.csv", "the_version6.csv"), ("version2.csv", "the_version2.csv")]:
        dst = os.path.join(RAW_DIR, local_name)
        if not (os.path.exists(dst) and os.path.getsize(dst) > 10000):
            url = f"https://raw.githubusercontent.com/bartosgaye/thedataset/master/{gh_name}"
            if not _download_file(url, dst) or os.path.getsize(dst) < 10000:
                # LFS fallback
                if os.path.exists(dst):
                    os.remove(dst)
                _download_file(f"https://media.githubusercontent.com/media/bartosgaye/thedataset/master/{gh_name}", dst)

    # 2. Teklia/IAM-line
    try:
        iam_pq = _hf_parquet_urls("Teklia/IAM-line").get("default", {})
        for split_key, fname in [("train", "train.parquet"), ("validation", "validation.parquet"), ("test", "test.parquet")]:
            urls = iam_pq.get(split_key, [])
            if urls:
                _download_file(urls[0], os.path.join(RAW_DIR, "iam", fname))
    except Exception as exc:
        print(f"[Uyarı] IAM API hatası: {exc}", flush=True)

    # 3. Teklia/RIMES-2011-line
    try:
        rimes_pq = _hf_parquet_urls("Teklia/RIMES-2011-line").get("default", {})
        for split_key, fname in [("validation", "val.parquet"), ("test", "test.parquet")]:
            urls = rimes_pq.get(split_key, [])
            if urls:
                _download_file(urls[0], os.path.join(RAW_DIR, "rimes", fname))
    except Exception as exc:
        print(f"[Uyarı] RIMES API hatası: {exc}", flush=True)

    # 4. treoa/turkic-ocr-generated-data (hand split)
    try:
        treoa_pq = _hf_parquet_urls("treoa/turkic-ocr-generated-data").get("hand", {})
        for split_key, fname in [("train", "train_1.parquet"), ("validation", "val.parquet"), ("test", "test.parquet")]:
            urls = treoa_pq.get(split_key, [])
            if urls:
                _download_file(urls[0], os.path.join(RAW_DIR, "treoa_hand", fname))
    except Exception as exc:
        print(f"[Uyarı] treoa API hatası: {exc}", flush=True)

    # 5. emredeveloper/turkish-ocr
    try:
        emre_pq = _hf_parquet_urls("emredeveloper/turkish-ocr").get("default", {})
        urls = emre_pq.get("train", [])
        if urls:
            _download_file(urls[0], os.path.join(RAW_DIR, "turkish_ocr", "train.parquet"))
    except Exception as exc:
        print(f"[Uyarı] turkish-ocr API hatası: {exc}", flush=True)


def load_the_and_mnist_chars() -> dict[str, list[np.ndarray]]:
    """T-H-E Dataset (version6 + version2) ve MNIST'ten gerçek insan el yazısı harfleri yükler."""
    char_bank: dict[str, list[np.ndarray]] = defaultdict(list)
    v6_path = os.path.join(RAW_DIR, "the_version6.csv")
    v2_path = os.path.join(RAW_DIR, "the_version2.csv")

    if os.path.exists(v6_path) and os.path.getsize(v6_path) > 10000:
        with open(v6_path, "r") as f:
            for line in f:
                parts = line.strip().split(",")
                if len(parts) < 785:
                    continue
                ch = THE_LABEL_MAP.get(int(float(parts[0])))
                if ch and ch in ALLOWED_CHARS:
                    char_bank[ch].append(np.array(parts[1:785], dtype=np.float32).reshape(28, 28).T)

    v2_counts: dict[str, int] = defaultdict(int)
    if os.path.exists(v2_path) and os.path.getsize(v2_path) > 10000:
        with open(v2_path, "r") as f:
            for line in f:
                parts = line.strip().split(",")
                if len(parts) < 785:
                    continue
                ch = THE_LABEL_MAP.get(int(float(parts[0])))
                if ch and v2_counts[ch] < 500:
                    char_bank[ch].append(np.array(parts[1:785], dtype=np.float32).reshape(28, 28).T)
                    v2_counts[ch] += 1

    for upper_ch, lower_ch in [("Ç", "ç"), ("Ş", "ş")]:
        if upper_ch not in char_bank and lower_ch in char_bank:
            char_bank[upper_ch] = char_bank[lower_ch][:800]

    if "İ" in char_bank:
        dotted = []
        for a in char_bank["İ"]:
            row_ink = (a > 0.25).sum(axis=1)
            active = np.where(row_ink > 0)[0]
            if len(active) >= 4 and any(
                row_ink[r] == 0 for r in range(int(active[0]) + 1, min(len(row_ink) - 1, int(active[0]) + 10))
            ):
                dotted.append(a)
        if len(dotted) >= 50:
            char_bank["İ"] = dotted

    mnist_ds = datasets.MNIST(root=os.path.join(RAW_DIR, "mnist"), train=True, download=True)
    digit_counts: dict[str, int] = defaultdict(int)
    for img, lbl in mnist_ds:
        d = str(int(lbl))
        if digit_counts[d] < 600:
            char_bank[d].append(np.array(img, dtype=np.float32) / 255.0)
            digit_counts[d] += 1

    return char_bank


def save_raw_char_samples(conn: sqlite3.Connection, char_bank: dict[str, list[np.ndarray]]) -> int:
    out_dir = os.path.join(IMG_DIR, "raw_chars")
    os.makedirs(out_dir, exist_ok=True)
    rows = []
    for ch, arrs in sorted(char_bank.items()):
        safe_name = f"u{ord(ch):04x}"
        src = "MNIST" if ch.isdigit() else "T-H-E Dataset (bartosgaye/thedataset)"
        note = "MNIST el yazısı rakam (28x28)" if ch.isdigit() else "200 katılımcılı insan el yazısı (28x28)"
        for idx, arr in enumerate(arrs[:8]):
            uint8 = np.clip((1.0 - arr) * 255.0, 0, 255).astype(np.uint8)
            rel_path = os.path.join("images", "raw_chars", f"{safe_name}_{idx}.png").replace("\\", "/")
            Image.fromarray(uint8, "L").save(os.path.join(DATA_DIR, rel_path))
            rows.append((src, ch, rel_path, note))
    insert_char_samples(conn, rows)
    return len(rows)


def _extract_parquet_split(
    conn: sqlite3.Connection,
    df: pd.DataFrame,
    source_name: str,
    folder_name: str,
    prefix: str,
    split: str,
    limit: int,
    text_type_fn,
) -> int:
    """Parquet DataFrame'inden etiketli satır görsellerini çıkarır ve DB'ye kaydeder (DRY)."""
    os.makedirs(os.path.join(IMG_DIR, folder_name, split), exist_ok=True)
    now = datetime.now(timezone.utc).isoformat()
    saved = 0
    batch_rows = []

    for _, row in df.iterrows():
        if saved >= limit:
            break
        text = " ".join(str(row["text"]).replace("’", "'").replace("‘", "'").strip().split())
        if not is_valid_label(text) or len(text) < 2:
            continue
        rel_path = os.path.join("images", folder_name, split, f"{prefix}_{saved:05d}.png").replace("\\", "/")
        dims = save_line_image_from_bytes(row["image"], rel_path)
        if not dims:
            continue
        w, h = dims
        batch_rows.append(
            (source_name, split, text, text_type_fn(row), rel_path, w, h, len(text), has_tr_char(text), now)
        )
        saved += 1

    insert_sample_rows(conn, batch_rows)
    return saved


def extract_iam_dataset(conn: sqlite3.Connection, limits: dict[str, int] | None = None) -> int:
    limits = limits or {"train": 4500, "val": 750, "test": 750}
    split_files = {
        "train": os.path.join(RAW_DIR, "iam", "train.parquet"),
        "val": os.path.join(RAW_DIR, "iam", "validation.parquet"),
        "test": os.path.join(RAW_DIR, "iam", "test.parquet"),
    }
    total = 0
    for split, pq_path in split_files.items():
        if not os.path.exists(pq_path):
            continue
        df = pd.read_parquet(pq_path).sample(frac=1.0, random_state=SEED).reset_index(drop=True)
        total += _extract_parquet_split(
            conn, df, "Teklia/IAM-line", "iam", "iam", split, limits[split], lambda _: "handwritten_line"
        )
    return total


def extract_treoa_turkish_handwriting(conn: sqlite3.Connection) -> int:
    specs = [
        ("train", os.path.join(RAW_DIR, "treoa_hand", "train_1.parquet"), 8500),
        ("train", os.path.join(RAW_DIR, "treoa_hand", "train_2.parquet"), 6500),
        ("val", os.path.join(RAW_DIR, "treoa_hand", "val.parquet"), 1000),
        ("test", os.path.join(RAW_DIR, "treoa_hand", "test.parquet"), 1000),
    ]
    total = 0
    for shard_idx, (split, pq_path, limit) in enumerate(specs):
        if not os.path.exists(pq_path):
            continue
        df = pd.read_parquet(pq_path, columns=["image", "text", "language", "paper_kind"])
        df = df[df["language"] == "tr"].sample(frac=1.0, random_state=SEED + shard_idx).reset_index(drop=True)
        total += _extract_parquet_split(
            conn,
            df,
            "treoa/turkic-ocr-hand",
            "treoa_tr",
            f"treoa_s{shard_idx}",
            split,
            limit,
            lambda r: f"handwritten_turkish_{r.get('paper_kind') or 'paper'}",
        )
    return total


def extract_rimes_dataset(conn: sqlite3.Connection, max_total: int = 1600) -> int:
    pq_sources = [os.path.join(RAW_DIR, "rimes", f) for f in ("val.parquet", "test.parquet")]
    frames = [pd.read_parquet(p) for p in pq_sources if os.path.exists(p)]
    if not frames:
        return 0
    df = pd.concat(frames, ignore_index=True).sample(frac=1.0, random_state=SEED).reset_index(drop=True)
    n = len(df)
    split_dfs = {
        "train": df.iloc[: int(n * 0.80)],
        "val": df.iloc[int(n * 0.80) : int(n * 0.90)],
        "test": df.iloc[int(n * 0.90) :],
    }
    total = 0
    for split, sub_df in split_dfs.items():
        lim = int(max_total * (0.80 if split == "train" else 0.10))
        total += _extract_parquet_split(
            conn, sub_df, "Teklia/RIMES-2011-line", "rimes", "rimes", split, lim, lambda _: "handwritten_line_cursive"
        )
    return total


def _crop_turkish_ocr_line(img_gray: np.ndarray) -> np.ndarray | None:
    h, _ = img_gray.shape
    center = img_gray[int(h * 0.35) : int(h * 0.65), 16:-16]
    if center.size == 0:
        return None
    row_std = center.std(axis=1)
    active_y = np.where(row_std > max(8.0, np.percentile(row_std, 65) + 4.0))[0]
    if len(active_y) < 6:
        return None
    band = center[max(0, int(active_y[0]) - 8) : min(center.shape[0], int(active_y[-1]) + 9), :]
    col_std = band.std(axis=0)
    active_x = np.where(col_std > max(6.0, np.percentile(col_std, 40)))[0]
    if len(active_x) < 12:
        return None
    crop = band[:, max(0, int(active_x[0]) - 10) : min(band.shape[1], int(active_x[-1]) + 11)]
    return None if (crop.shape[0] < 14 or crop.shape[1] < 24) else crop


def extract_emre_turkish_ocr(conn: sqlite3.Connection, max_samples: int = 150) -> int:
    ann_path = os.path.join(RAW_DIR, "turkish_ocr_annotations.jsonl")
    if not os.path.exists(ann_path):
        return 0
    os.makedirs(os.path.join(IMG_DIR, "turkish_ocr"), exist_ok=True)
    raw_cache = os.path.join(RAW_DIR, "turkish_ocr_imgs")
    os.makedirs(raw_cache, exist_ok=True)

    with open(ann_path, "r", encoding="utf-8") as f:
        rows = [json.loads(l) for l in f if l.strip()]

    candidates = [
        r for r in rows
        if "\n" not in r["transcript"].strip()
        and 3 <= len(r["transcript"].strip()) <= 48
        and is_valid_label(r["transcript"].strip())
    ][:max_samples]

    now = datetime.now(timezone.utc).isoformat()
    batch_rows = []
    saved = 0
    for idx, r in enumerate(candidates):
        raw_p = os.path.join(raw_cache, r["image"])
        if not os.path.exists(raw_p):
            try:
                urllib.request.urlretrieve(
                    f"https://huggingface.co/datasets/emredeveloper/turkish-ocr/resolve/main/images/{r['image']}",
                    raw_p,
                )
            except Exception:
                continue
        try:
            im_gray = np.array(Image.open(raw_p).convert("L"))
        except Exception:
            continue
        crop = _crop_turkish_ocr_line(im_gray)
        if crop is None:
            continue
        split = "val" if idx % 10 == 0 else ("test" if idx % 10 == 1 else "train")
        rel_path = os.path.join("images", "turkish_ocr", f"trocr_{saved:04d}.png").replace("\\", "/")
        Image.fromarray(crop, "L").save(os.path.join(DATA_DIR, rel_path))
        text = " ".join(r["transcript"].strip().split())
        ttype = "handwritten_tr" if r.get("text_type") == "handwritten" else "printed_tr"
        batch_rows.append(
            ("emredeveloper/turkish-ocr", split, text, ttype, rel_path, crop.shape[1], crop.shape[0], len(text), has_tr_char(text), now)
        )
        saved += 1

    insert_sample_rows(conn, batch_rows)
    return saved


def _word_pool() -> list[str]:
    pool = []
    for w in TURKISH_VOCAB_WORDS:
        pool.extend([w, w.lower(), w.capitalize()])
    return pool


def _random_turkish_pseudo_word() -> str:
    """Modelin sadece sabit kelimeleri ezberlemeyip her Türkçe harf birleşimini okumasını sağlar."""
    vowels = "aeıioöuü"
    consonants = "bcçdfgğhjklmnprsştvyz"
    syllables = []
    for _ in range(random.randint(2, 4)):
        r = random.random()
        if r < 0.55:
            syllables.append(random.choice(consonants) + random.choice(vowels))
        elif r < 0.85:
            syllables.append(random.choice(consonants) + random.choice(vowels) + random.choice(consonants))
        else:
            syllables.append(random.choice(vowels) + random.choice(consonants))
    word = "".join(syllables)
    mode = random.random()
    if mode < 0.35:
        return word.replace("i", "İ").replace("ı", "I").upper()
    if mode < 0.65:
        first = "İ" if word[0] == "i" else ("I" if word[0] == "ı" else word[0].upper())
        return first + word[1:]
    return word


def _compose_real_stroke_word(word: str, char_bank: dict[str, list[np.ndarray]]) -> np.ndarray:
    canvas_h = 64
    cursor_x = random.randint(10, 18)
    glyphs = []
    for ch in word:
        if ch == " ":
            cursor_x += random.randint(13, 24)
            continue
        pool = char_bank.get(ch) or char_bank.get(ch.upper()) or char_bank.get(ch.lower())
        if not pool:
            continue
        raw = random.choice(pool)
        ys, xs = np.where(raw > 0.15)
        crop = raw[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1] if len(ys) else raw
        gh, gw = crop.shape
        if gh < 2 or gw < 2:
            continue
        if ch.isupper() or ch.isdigit() or ch in TALL_LOWER:
            th, by = random.randint(26, 40), 46 + random.randint(-4, 4)
        elif ch in DESCENDERS:
            th, by = random.randint(26, 36), 54 + random.randint(-3, 3)
        else:
            th, by = random.randint(19, 29), 46 + random.randint(-4, 4)
        tw = max(6, int(round(gw * (th / float(gh)))))
        pil_g = Image.fromarray((crop * 255).astype(np.uint8), "L").resize((tw, th), Image.Resampling.BILINEAR)
        pil_g = pil_g.rotate(random.uniform(-10.0, 10.0), resample=Image.Resampling.BILINEAR, expand=True, fillcolor=0)
        g_arr = np.array(pil_g, dtype=np.float32) / 255.0
        nh, nw = g_arr.shape
        glyphs.append((cursor_x, max(2, min(canvas_h - nh - 2, by - nh)), g_arr))
        cursor_x += nw + random.randint(-3, 6)

    total_w = max(80, cursor_x + random.randint(10, 18))
    paper = np.full((canvas_h, total_w), random.uniform(210, 250), dtype=np.float32)
    paper += np.linspace(random.uniform(-18, 18), random.uniform(-18, 18), total_w, dtype=np.float32)[None, :]
    paper = np.clip(paper + np.random.normal(0, random.uniform(1.5, 5.0), (canvas_h, total_w)), 165, 255)
    # Opsiyonel defter çizgisi / kareli arka plan
    if random.random() < 0.25:
        line_y = random.randint(44, 52)
        paper[line_y : line_y + 1, :] = np.minimum(paper[line_y : line_y + 1, :], random.uniform(165, 205))
    ink = random.uniform(8, 95)
    for gx, gy, g_arr in glyphs:
        nh, nw = g_arr.shape
        ex, ey = min(total_w, gx + nw), min(canvas_h, gy + nh)
        sub = g_arr[: ey - gy, : ex - gx]
        paper[gy:ey, gx:ex] = paper[gy:ey, gx:ex] * (1.0 - sub) + ink * sub
    out = Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8), "L")
    if random.random() > 0.50:
        out = out.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.2, 0.65)))
    return np.array(out, dtype=np.uint8)


def _generate_split_samples(
    conn: sqlite3.Connection,
    total: int,
    source_name: str,
    folder_name: str,
    prefix: str,
    text_type: str,
    sample_fn,
) -> int:
    """80/10/10 split oluşturma ve DB kaydı için ortak üretici (DRY)."""
    now = datetime.now(timezone.utc).isoformat()
    targets = {"train": int(total * 0.80), "val": int(total * 0.10), "test": total - int(total * 0.80) - int(total * 0.10)}
    saved_total = 0

    for split, count in targets.items():
        os.makedirs(os.path.join(IMG_DIR, folder_name, split), exist_ok=True)
        batch_rows = []
        for i in range(count):
            result = sample_fn()
            if not result:
                continue
            text, pil_im = result
            rel_path = os.path.join("images", folder_name, split, f"{prefix}_{i:05d}.png").replace("\\", "/")
            pil_im.save(os.path.join(DATA_DIR, rel_path))
            w, h = pil_im.size
            batch_rows.append(
                (source_name, split, text, text_type, rel_path, w, h, len(text), has_tr_char(text), now)
            )
        insert_sample_rows(conn, batch_rows)
        saved_total += len(batch_rows)
    return saved_total


def build_the_turkish_words(conn: sqlite3.Connection, char_bank: dict[str, list[np.ndarray]], total: int = 10500) -> int:
    word_pool = _word_pool()

    def make_sample():
        r = random.random()
        if r < 0.52:
            text = random.choice(word_pool)
        elif r < 0.72:
            w1, w2 = random.choice(TURKISH_VOCAB_WORDS), random.choice(TURKISH_VOCAB_WORDS)
            text = f"{w1} {w2}" if random.random() < 0.65 else f"{w1.lower()} {w2.lower()}"
        elif r < 0.90:
            # Ezberi kıran rastgele Türkçe hece/kelime birleşimleri
            text = _random_turkish_pseudo_word() if random.random() < 0.6 else f"{_random_turkish_pseudo_word()} {_random_turkish_pseudo_word()}"
        else:
            text = f"{random.choice(TURKISH_VOCAB_WORDS)} {random.randint(1, 2026)}"
        text = " ".join(text.split())
        if not is_valid_label(text):
            return None
        return text, Image.fromarray(_compose_real_stroke_word(text, char_bank), "L")

    return _generate_split_samples(
        conn, total, "T-H-E+MNIST Composed", "the_turkish_words", "thew", "handwritten_turkish_real_strokes", make_sample
    )


def build_styled_turkish_handwriting(conn: sqlite3.Connection, total: int = 9500) -> int:
    font_candidates = [
        # macOS el yazısı, bitişik (cursive), keçe kalem, tebeşir ve baskı Türkçe fontları (24 çeşit!)
        "/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf",
        "/System/Library/Fonts/Noteworthy.ttc",
        "/System/Library/Fonts/MarkerFelt.ttc",
        "/System/Library/Fonts/Supplemental/ChalkboardSE.ttc",
        "/System/Library/Fonts/Supplemental/Comic Sans MS.ttf",
        "/System/Library/Fonts/Supplemental/Comic Sans MS Bold.ttf",
        "/System/Library/Fonts/Supplemental/Brush Script.ttf",
        "/System/Library/Fonts/Supplemental/SnellRoundhand.ttc",
        "/System/Library/Fonts/Supplemental/Savoye LET.ttc",
        "/System/Library/Fonts/Supplemental/Papyrus.ttc",
        "/System/Library/Fonts/Supplemental/AmericanTypewriter.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Italic.ttf",
        "/System/Library/Fonts/Supplemental/Arial Narrow.ttf",
        "/System/Library/Fonts/Supplemental/Georgia.ttf",
        "/System/Library/Fonts/Supplemental/Georgia Italic.ttf",
        "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
        "/System/Library/Fonts/Supplemental/Times New Roman Italic.ttf",
        "/System/Library/Fonts/Supplemental/Courier New.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/System/Library/Fonts/Avenir.ttc",
        "/System/Library/Fonts/Palatino.ttc",
        # Windows fallback fonts
        "C:/Windows/Fonts/Inkfree.ttf", "C:/Windows/Fonts/segoesc.ttf", "C:/Windows/Fonts/segoescb.ttf",
        "C:/Windows/Fonts/segoepr.ttf", "C:/Windows/Fonts/segoeprb.ttf", "C:/Windows/Fonts/comic.ttf",
        "C:/Windows/Fonts/comicbd.ttf", "C:/Windows/Fonts/calibri.ttf",
    ]
    valid_fonts = [f for f in font_candidates if os.path.exists(f)]
    word_pool = _word_pool()

    def make_sample():
        r = random.random()
        if r < 0.50:
            text = random.choice(word_pool)
        elif r < 0.78:
            text = f"{random.choice(TURKISH_VOCAB_WORDS)} {random.choice(TURKISH_VOCAB_WORDS)}"
            if random.random() < 0.45:
                text = text.lower()
        else:
            text = _random_turkish_pseudo_word() if random.random() < 0.5 else f"{_random_turkish_pseudo_word()} {_random_turkish_pseudo_word()}"
        if not is_valid_label(text):
            return None
        fp = random.choice(valid_fonts) if valid_fonts else None
        font = ImageFont.truetype(fp, random.randint(24, 48)) if fp else ImageFont.load_default()
        bbox = ImageDraw.Draw(Image.new("L", (10, 10), 255)).textbbox((0, 0), text, font=font)
        pad_x, pad_y = random.randint(12, 30), random.randint(8, 20)
        cw = max(72, (bbox[2] - bbox[0]) + pad_x * 2)
        ch = max(64, (bbox[3] - bbox[1]) + pad_y * 2)
        bg = random.randint(200, 252)
        img = Image.new("L", (cw, ch), color=bg)
        draw = ImageDraw.Draw(img)
        if random.random() < 0.40:
            lc = random.randint(165, 212)
            draw.line([(0, ch - random.randint(8, 16)), (cw, ch - random.randint(8, 16))], fill=lc, width=1)
            if random.random() < 0.45:
                for gx in range(0, cw, random.randint(18, 28)):
                    draw.line([(gx, 0), (gx, ch)], fill=min(230, lc + 10), width=1)
        draw.text((pad_x - bbox[0], pad_y - bbox[1]), text, fill=random.randint(6, 95), font=font, stroke_width=random.choice([0, 0, 0, 1]))
        img = img.rotate(random.uniform(-9.0, 9.0), resample=Image.Resampling.BILINEAR, expand=False, fillcolor=bg)
        arr = np.array(img, dtype=np.float32) + np.linspace(random.uniform(-24, 24), random.uniform(-24, 24), cw, dtype=np.float32)[None, :]
        arr += np.random.normal(0, random.uniform(1.5, 5.5), arr.shape).astype(np.float32)
        img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "L")
        if random.random() > 0.55:
            img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.2, 0.65)))
        new_w = max(64, int(round(cw * (64.0 / ch))))
        return text, img.resize((new_w, 64), Image.Resampling.LANCZOS)

    return _generate_split_samples(
        conn, total, "Turkish Camera/Paper Sim", "turkish_paper_sim", "trsim", "handwritten_font_paper", make_sample
    )
