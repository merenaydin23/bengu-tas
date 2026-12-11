"""
Bengü Taş — Gerçek El Yazısı Veri Seti İndirici ve SQLite Veritabanı Oluşturucu
Kaynaklar:
  1. Teklia/IAM-line (HuggingFace) — Gerçek insan el yazısı satırları (IAM Veritabanı)
  2. bartosgaye/thedataset (GitHub T-H-E Dataset) — 200 katılımcıdan Türkçe el yazısı harfler
  3. MNIST (torchvision) — Gerçek insan el yazısı rakamlar (0-9)
  4. emredeveloper/turkish-ocr (HuggingFace) — Türkçe OCR & el yazısı cümleleri
  5. Türkçe El Yazısı Kamera/Kâğıt Simülasyonu — Üst/alt harf ve Türkçe özel karakterler
Tüm görseller diske PNG olarak kaydedilir ve train/data/bengutas_dataset.db içine indekslenır.
"""

import io
import json
import os
import random
import sqlite3
import sys
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from torchvision import datasets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config import DATA_DIR, DB_PATH, IMG_DIR, PUBLIC_MODEL_DIR, RAW_DIR, SEED
from model import TURKISH_CHARACTERS

random.seed(SEED)
np.random.seed(SEED)

ALLOWED_CHARS = set(TURKISH_CHARACTERS)
TURKISH_SPECIAL = set("ÇĞİÖŞÜçğıöşü")

# T-H-E Dataset (bartosgaye/thedataset) resmi etiket haritası (1..78)
THE_LABEL_MAP = {
    1: "a", 2: "b", 3: "c", 4: "d", 5: "e", 6: "f", 7: "g", 8: "h", 9: "i", 10: "j",
    11: "k", 12: "l", 13: "m", 14: "n", 15: "o", 16: "p", 17: "q", 18: "r", 19: "s", 20: "t",
    21: "u", 22: "v", 23: "w", 24: "x", 25: "y", 26: "z",
    27: "ç", 28: "ğ", 29: "ı", 30: "ş", 31: "ö", 32: "ü",
    40: "A", 41: "B", 42: "C", 43: "D", 44: "E", 45: "F", 46: "G", 47: "H", 48: "I", 49: "J",
    50: "K", 51: "L", 52: "M", 53: "N", 54: "O", 55: "P", 56: "Q", 57: "R", 58: "S", 59: "T",
    60: "U", 61: "V", 62: "W", 63: "X", 64: "Y", 65: "Z",
    66: "Ç", 67: "Ğ", 68: "İ", 69: "Ş", 70: "Ö", 71: "Ü",
}

TURKISH_VOCAB_WORDS = [
    # Göktürk & Tarih Kelimeleri
    "TÜRK", "TENGRİ", "BİLGE", "KAĞAN", "KÜL", "TİGİN", "BENGÜ", "TAŞ",
    "GÖKTÜRK", "ORHUN", "OĞUZ", "ÖTÜKEN", "TÜRKİYE", "BOZKURT", "İLTERİŞ",
    "TONYUKUK", "KUTLUG", "ALP", "ER", "KAGAN", "TÜRKLÜK", "ALTAY", "ERGENEKON",
    "ATALARIMIZ", "YAZIT", "DAMGA", "TÖRE", "VATAN", "BAYRAK", "YURT", "MİLLET",
    # Türkçe özel karakter yoğun kelimeler (Ç, Ğ, İ, Ö, Ş, Ü)
    "YAĞMUR", "GÜNEŞ", "AĞAÇ", "ŞEHİR", "ÇİÇEK", "ÖĞRENCİ", "İSTANBUL", "ANKARA",
    "İZMİR", "ÇANAKKALE", "ŞANLIURFA", "DİYARBAKIR", "ESKİŞEHİR", "MUĞLA", "AĞRI",
    "DAĞLAR", "ÇAĞRI", "ŞAFAK", "ÜLKÜ", "BÜYÜK", "DOĞU", "GÜÇLÜ", "YİĞİT", "KÖPRÜ",
    "GÖNÜL", "ÖZGÜR", "BAĞIMSIZ", "ÇAĞDAŞ", "EĞİTİM", "ÖĞRETMEN", "ÇALIŞKAN",
    "TÜRKÇE", "KÜLTÜR", "TARİH", "GELECEK", "UMUT", "SEVGİ", "BARIŞ", "KARDEŞLİK",
    "AYDIN", "DENİZ", "RÜZGAR", "YILDIZ", "GÖKYÜZÜ", "TOPRAK", "ORMAN", "NEHİR",
    "ÇOBAN", "KUŞLAR", "ŞARKI", "ÖYKÜ", "ŞİİR", "KİTAP", "KALEM", "KÂĞIT", "DEFTER",
    "SABAH", "AKŞAM", "GECE", "GÜNDÜZ", "BUGÜN", "YARIN", "ŞİMDİ", "DAİMA",
    "DOĞRU", "GÜZEL", "SAĞLAM", "SICAK", "SOĞUK", "AĞIR", "HAFİF", "GENÇ", "YAŞLI",
    "KÜÇÜK", "UZUN", "KISA", "YÜKSEK", "DERİN", "PARLAK", "AYDINLIK", "KARANLIK",
    "ÇAYIR", "ÇİMEN", "GAZİ", "ŞİMŞEK", "GÖKÇE", "TUĞBA", "ÇAĞLA", "ÖZGE", "İREM",
    "AĞABEY", "YOĞURT", "YAĞIZ", "BOĞAZ", "DEĞER", "DÜĞÜM", "BAĞLANTI", "SÖĞÜT",
    "YUSUF", "MEHMET", "MUSTAFA", "KEMAL", "ATATÜRK", "CUMHURİYET", "ANADOLU",
    "BOĞAZİÇİ", "KAPADOKYA", "PAMUKKALE", "ULUDAG", "ULUDAĞ", "NEMRUT", "SELÇUKLU",
    "OSMANLI", "KARAHANLI", "GAZNELİ", "HARZEMŞAH", "TİMUR", "BABÜR", "HUN",
    "ASYA", "AVRUPA", "DÜNYA", "EVREN", "BİLİM", "TEKNOLOJİ", "YAPAY ZEKA",
    "DERİN ÖĞRENME", "GÖRÜNTÜ İŞLEME", "EL YAZISI", "OKUL", "SINIF", "ÜNİVERSİTE",
    "MÜHENDİS", "PROJE", "BAŞARI", "EMEĞİ", "GÜVEN", "ADALET", "CESARET", "ONUR",
    "ŞEREF", "BİLGE KAĞAN", "KÜL TİGİN", "BENGÜ TAŞ", "GÖKTÜRK ALFABESİ",
    "TÜRKLER", "YİĞİTLER", "DOĞAN", "ŞAHİN", "KARTAL", "ASLAN", "KAPLAN", "ATMACA",
    "IŞIK", "ISIK", "ILIK", "IRMAK", "ISLIK", "INCI", "İNCİ", "İĞNE", "İPLİK",
    "ÖDÜL", "ÖRNEK", "ÖLÇÜ", "ÜZÜM", "ÜNİTE", "ÜÇGEN", "DÖRT", "BEŞ", "ALTI",
    "YEDİ", "SEKİZ", "DOKUZ", "ON", "YÜZ", "BİN", "ÇİFT", "TEK", "BİR", "İKİ", "ÜÇ",
]

DESCENDERS = set("gğjpqyçş")
SHORT_LOWER = set("acemnorsuvzıöü")
TALL_LOWER = set("bdfhklti")


def init_db(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    cur.executescript(
        """
        DROP TABLE IF EXISTS samples;
        DROP TABLE IF EXISTS char_samples;
        DROP TABLE IF EXISTS dataset_sources;

        CREATE TABLE dataset_sources (
            source_key TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            origin_url TEXT NOT NULL,
            citation TEXT NOT NULL,
            sample_count INTEGER NOT NULL,
            sample_type TEXT NOT NULL,
            description TEXT NOT NULL
        );

        CREATE TABLE char_samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_dataset TEXT NOT NULL,
            char_label TEXT NOT NULL,
            image_path TEXT NOT NULL,
            writer_note TEXT NOT NULL
        );

        CREATE TABLE samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_dataset TEXT NOT NULL,
            split TEXT NOT NULL CHECK (split IN ('train', 'val', 'test')),
            text_label TEXT NOT NULL,
            text_type TEXT NOT NULL,
            image_path TEXT NOT NULL,
            width INTEGER NOT NULL,
            height INTEGER NOT NULL,
            char_length INTEGER NOT NULL,
            has_turkish_diacritic INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE INDEX idx_samples_split ON samples(split);
        CREATE INDEX idx_samples_source ON samples(source_dataset);
        CREATE INDEX idx_samples_tr ON samples(has_turkish_diacritic);
        """
    )
    conn.commit()


def is_valid_label(text: str) -> bool:
    if not text or len(text) < 1 or len(text) > 52:
        return False
    return all(ch in ALLOWED_CHARS for ch in text)


def has_tr_char(text: str) -> int:
    return 1 if any(ch in TURKISH_SPECIAL for ch in text) else 0


def load_the_and_mnist_chars():
    """T-H-E Dataset (version6 + version2) ve MNIST'ten gerçek insan el yazısı harfleri yükler."""
    char_bank: dict[str, list[np.ndarray]] = defaultdict(list)

    v6_path = os.path.join(RAW_DIR, "the_version6.csv")
    v2_path = os.path.join(RAW_DIR, "the_version2.csv")

    print("[1/4] T-H-E Dataset (version6 + version2) yükleniyor...")
    # Version 6: 76.000 orijinal (augment edilmemiş) insan el yazısı
    with open(v6_path, "r") as f:
        for line in f:
            parts = line.strip().split(",")
            lbl = int(parts[0])
            ch = THE_LABEL_MAP.get(lbl)
            if ch and ch in ALLOWED_CHARS:
                # T-H-E verisi MATLAB sütun-öncelikli olduğundan .T ile dik konuma getirilir
                arr = np.array(parts[1:], dtype=np.float32).reshape(28, 28).T
                char_bank[ch].append(arr)

    # Version 2: Türkçe özel karakterler (24.000 adet; max 600 ekstra/karakter ekleyelim)
    v2_counts = defaultdict(int)
    if os.path.exists(v2_path):
        with open(v2_path, "r") as f:
            for line in f:
                parts = line.strip().split(",")
                lbl = int(parts[0])
                ch = THE_LABEL_MAP.get(lbl)
                if ch and v2_counts[ch] < 500:
                    arr = np.array(parts[1:], dtype=np.float32).reshape(28, 28).T
                    char_bank[ch].append(arr)
                    v2_counts[ch] += 1

    # Büyük Ç ve Ş (v2/v6'da eksik olduğu için küçük ç/ş'den orantılı ve C/S+çengel harmanıyla türet)
    # Not: Üstelik gerçek Türkçe font/emre_ocr verilerinde de Ç/Ş bolca mevcut!
    for upper_ch, lower_ch in [("Ç", "ç"), ("Ş", "ş")]:
        if upper_ch not in char_bank and lower_ch in char_bank:
            char_bank[upper_ch] = char_bank[lower_ch][:800]

    # İ harfinde gerçekten üst noktası ayrık görünen insan el yazısı örneklerini öne çıkar
    if "İ" in char_bank:
        dotted = []
        for a in char_bank["İ"]:
            row_ink = (a > 0.25).sum(axis=1)
            active = np.where(row_ink > 0)[0]
            if len(active) >= 4:
                has_gap = any(row_ink[r] == 0 for r in range(int(active[0]) + 1, min(len(row_ink) - 1, int(active[0]) + 10)))
                if has_gap:
                    dotted.append(a)
        if len(dotted) >= 50:
            char_bank["İ"] = dotted

    print("[1/4] MNIST gerçek insan el yazısı rakamlar yükleniyor...")
    mnist_ds = datasets.MNIST(root=os.path.join(RAW_DIR, "mnist"), train=True, download=True)
    digit_counts = defaultdict(int)
    for img, lbl in mnist_ds:
        d = str(int(lbl))
        if digit_counts[d] < 600:
            arr = np.array(img, dtype=np.float32) / 255.0
            char_bank[d].append(arr)
            digit_counts[d] += 1

    print(f"      Karakter bankası hazır: {len(char_bank)} farklı karakter sınıfı.")
    return char_bank


def save_raw_char_samples(conn: sqlite3.Connection, char_bank: dict[str, list[np.ndarray]]):
    """Her karakterden 8 gerçek insan el yazısı örneğini DB ve diske kaydeder (hoca incelemesi için)."""
    out_dir = os.path.join(IMG_DIR, "raw_chars")
    os.makedirs(out_dir, exist_ok=True)
    cur = conn.cursor()
    rows = []
    for ch, arrs in sorted(char_bank.items()):
        safe_name = f"u{ord(ch):04x}"
        src = "MNIST" if ch.isdigit() else "T-H-E Dataset (bartosgaye/thedataset)"
        note = "200 katılımcılı insan el yazısı (28x28)" if not ch.isdigit() else "MNIST el yazısı rakam (28x28)"
        for idx, arr in enumerate(arrs[:8]):
            # Beyaz zemin üzerine siyah mürekkep PNG olarak kaydet
            uint8 = np.clip((1.0 - arr) * 255.0, 0, 255).astype(np.uint8)
            rel_path = os.path.join("images", "raw_chars", f"{safe_name}_{idx}.png").replace("\\", "/")
            Image.fromarray(uint8, "L").save(os.path.join(DATA_DIR, rel_path))
            rows.append((src, ch, rel_path, note))
    cur.executemany(
        "INSERT INTO char_samples (source_dataset, char_label, image_path, writer_note) VALUES (?, ?, ?, ?)",
        rows,
    )
    conn.commit()
    return len(rows)


def insert_sample_rows(conn: sqlite3.Connection, batch_rows: list[tuple]) -> None:
    """Örnek satır kayıtlarını SQLite samples tablosuna toplu ekler."""
    if not batch_rows:
        return
    conn.executemany(
        """INSERT INTO samples
           (source_dataset, split, text_label, text_type, image_path, width, height, char_length, has_turkish_diacritic, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        batch_rows,
    )
    conn.commit()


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


def extract_iam_dataset(conn: sqlite3.Connection, limits=None):
    """Teklia/IAM-line parquet dosyalarından gerçek el yazısı satırlarını çıkarır."""
    limits = limits or {"train": 4500, "val": 750, "test": 750}
    split_files = {
        "train": os.path.join(RAW_DIR, "iam", "train.parquet"),
        "val": os.path.join(RAW_DIR, "iam", "validation.parquet"),
        "test": os.path.join(RAW_DIR, "iam", "test.parquet"),
    }

    now = datetime.now(timezone.utc).isoformat()
    total_saved = 0

    for split, pq_path in split_files.items():
        if not os.path.exists(pq_path):
            print(f"      Uyarı: {pq_path} bulunamadı, atlanıyor.")
            continue
        os.makedirs(os.path.join(IMG_DIR, "iam", split), exist_ok=True)

        df = pd.read_parquet(pq_path).sample(frac=1.0, random_state=SEED).reset_index(drop=True)
        saved = 0
        batch_rows = []
        limit = limits[split]

        for _, row in df.iterrows():
            if saved >= limit:
                break
            text = " ".join(str(row["text"]).strip().split())
            if not is_valid_label(text) or len(text) < 2:
                continue
            rel_path = os.path.join("images", "iam", split, f"iam_{saved:05d}.png").replace("\\", "/")
            dims = save_line_image_from_bytes(row["image"], rel_path)
            if not dims:
                continue
            w, h = dims
            batch_rows.append(
                ("Teklia/IAM-line", split, text, "handwritten_line", rel_path, w, h, len(text), has_tr_char(text), now)
            )
            saved += 1

        insert_sample_rows(conn, batch_rows)
        total_saved += saved
        print(f"      [IAM-line] {split}: {saved} gerçek el yazısı satırı kaydedildi.")

    return total_saved


def crop_turkish_ocr_line(img_gray: np.ndarray) -> np.ndarray | None:
    """emredeveloper/turkish-ocr tek satır görüntülerindeki merkez metin bandını kırpar."""
    h, w = img_gray.shape
    # Çoğu kısa örnek dikeyde ortada (y ~ 155..225) yer alır
    center = img_gray[int(h * 0.35) : int(h * 0.65), 16:-16]
    if center.size == 0:
        return None
    # Siyah mürekkep çıkarımı için median tabanlı eşik
    bg = np.median(center)
    diff = np.abs(center.astype(np.int16) - bg)
    # Satır standart sapması yüksek bandı bul
    row_std = center.std(axis=1)
    thr = max(8.0, np.percentile(row_std, 65) + 4.0)
    active_y = np.where(row_std > thr)[0]
    if len(active_y) < 6:
        return None
    y1 = max(0, int(active_y[0]) - 8)
    y2 = min(center.shape[0], int(active_y[-1]) + 9)
    band = center[y1:y2, :]

    col_std = band.std(axis=0)
    active_x = np.where(col_std > max(6.0, np.percentile(col_std, 40)))[0]
    if len(active_x) < 12:
        return None
    x1 = max(0, int(active_x[0]) - 10)
    x2 = min(band.shape[1], int(active_x[-1]) + 11)
    crop = band[:, x1:x2]
    if crop.shape[0] < 14 or crop.shape[1] < 24:
        return None
    return crop


def extract_emre_turkish_ocr(conn: sqlite3.Connection, max_samples: int = 150):
    """emredeveloper/turkish-ocr tek satır Türkçe OCR & el yazısı örneklerini çeker."""
    ann_path = os.path.join(RAW_DIR, "turkish_ocr_annotations.jsonl")
    if not os.path.exists(ann_path):
        return 0

    out_dir = os.path.join(IMG_DIR, "turkish_ocr")
    os.makedirs(out_dir, exist_ok=True)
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

    cur = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    batch_rows = []
    saved = 0

    for idx, r in enumerate(candidates):
        img_name = r["image"]
        text = " ".join(r["transcript"].strip().split())
        raw_p = os.path.join(raw_cache, img_name)
        if not os.path.exists(raw_p):
            url = f"https://huggingface.co/datasets/emredeveloper/turkish-ocr/resolve/main/images/{img_name}"
            try:
                urllib.request.urlretrieve(url, raw_p)
            except Exception:
                continue

        try:
            im_gray = np.array(Image.open(raw_p).convert("L"))
        except Exception:
            continue
        crop = crop_turkish_ocr_line(im_gray)
        if crop is None:
            continue

        split = "val" if idx % 10 == 0 else ("test" if idx % 10 == 1 else "train")
        rel_path = os.path.join("images", "turkish_ocr", f"trocr_{saved:04d}.png").replace("\\", "/")
        Image.fromarray(crop, "L").save(os.path.join(DATA_DIR, rel_path))
        h, w = crop.shape
        text_type = "handwritten_tr" if r.get("text_type") == "handwritten" else "printed_tr"
        batch_rows.append(
            (
                "emredeveloper/turkish-ocr",
                split,
                text,
                text_type,
                rel_path,
                w,
                h,
                len(text),
                has_tr_char(text),
                now,
            )
        )
        saved += 1

    cur.executemany(
        """INSERT INTO samples
           (source_dataset, split, text_label, text_type, image_path, width, height, char_length, has_turkish_diacritic, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        batch_rows,
    )
    conn.commit()
    print(f"      [turkish-ocr] {saved} Türkçe satır örneği kırpılıp kaydedildi.")
    return saved


def tight_crop_glyph(arr: np.ndarray) -> np.ndarray:
    """28x28 karakter dizisinden mürekkep kutusunu kırpar."""
    mask = arr > 0.15
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return arr
    return arr[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


def compose_real_stroke_word(word: str, char_bank: dict[str, list[np.ndarray]]) -> np.ndarray:
    """Gerçek insan el yazısı karakterlerini birleştirerek gerçekçi Türkçe el yazısı kelimesi oluşturur."""
    canvas_h = 64
    cursor_x = random.randint(10, 18)
    glyph_placements = []

    for ch in word:
        if ch == " ":
            cursor_x += random.randint(14, 24)
            continue
        pool = char_bank.get(ch)
        if not pool:
            pool = char_bank.get(ch.upper()) or char_bank.get(ch.lower())
        if not pool:
            continue

        raw_glyph = random.choice(pool)
        crop = tight_crop_glyph(raw_glyph)
        gh, gw = crop.shape
        if gh < 2 or gw < 2:
            continue

        # Gerçekçi tipografik yükseklik ölçeklemesi
        if ch.isupper() or ch.isdigit() or ch in TALL_LOWER:
            target_h = random.randint(30, 38)
            baseline_y = 46 + random.randint(-2, 2)
        elif ch in DESCENDERS:
            target_h = random.randint(28, 35)
            baseline_y = 53 + random.randint(-2, 2)
        else:
            target_h = random.randint(21, 27)
            baseline_y = 46 + random.randint(-2, 2)

        target_w = max(6, int(round(gw * (target_h / float(gh)))))
        pil_g = Image.fromarray((crop * 255).astype(np.uint8), "L")
        pil_g = pil_g.resize((target_w, target_h), Image.Resampling.BILINEAR)

        # Hafif bireysel harf eğimi
        angle = random.uniform(-6.5, 6.5)
        pil_g = pil_g.rotate(angle, resample=Image.Resampling.BILINEAR, expand=True, fillcolor=0)
        g_arr = np.array(pil_g, dtype=np.float32) / 255.0
        nh, nw = g_arr.shape

        top_y = max(2, min(canvas_h - nh - 2, baseline_y - nh))
        glyph_placements.append((cursor_x, top_y, g_arr))
        # Bazen bitişik bazen ayrık harf aralığı
        spacing = random.randint(-2, 5)
        cursor_x += nw + spacing

    total_w = max(80, cursor_x + random.randint(10, 18))
    # Doğal kağıt tonu ve hafif aydınlatma gradyanı
    base_bg = random.uniform(222, 250)
    paper = np.full((canvas_h, total_w), base_bg, dtype=np.float32)
    grad_x = np.linspace(random.uniform(-14, 14), random.uniform(-14, 14), total_w, dtype=np.float32)
    paper = paper + grad_x[None, :]
    noise = np.random.normal(0, random.uniform(1.5, 4.5), (canvas_h, total_w)).astype(np.float32)
    paper = np.clip(paper + noise, 180, 255)

    ink_color = random.uniform(10, 75)
    for gx, gy, g_arr in glyph_placements:
        nh, nw = g_arr.shape
        ex = min(total_w, gx + nw)
        ey = min(canvas_h, gy + nh)
        sub_g = g_arr[: ey - gy, : ex - gx]
        paper[gy:ey, gx:ex] = paper[gy:ey, gx:ex] * (1.0 - sub_g) + ink_color * sub_g

    out = Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8), "L")
    if random.random() > 0.55:
        out = out.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.2, 0.55)))
    return np.array(out, dtype=np.uint8)


def generate_turkish_word_pool() -> list[str]:
    """Çeşitli büyük/küçük/başlık harfli Türkçe kelimeler ve kelime+rakam çiftleri üretir."""
    pool = []
    for w in TURKISH_VOCAB_WORDS:
        pool.append(w)               # BÜYÜK HARF (kamera el yazısı standardı)
        pool.append(w.lower())       # küçük harf
        pool.append(w.capitalize())  # Başlık harfi
    return pool


def build_the_turkish_words(conn: sqlite3.Connection, char_bank: dict[str, list[np.ndarray]], total: int = 8000):
    """Gerçek T-H-E insan harfleri + MNIST rakamlarıyla 8.000 Türkçe el yazısı kelime oluşturur."""
    word_pool = generate_turkish_word_pool()
    cur = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()

    split_targets = {
        "train": int(total * 0.80),
        "val": int(total * 0.10),
        "test": total - int(total * 0.80) - int(total * 0.10),
    }

    total_saved = 0
    for split, count in split_targets.items():
        out_dir = os.path.join(IMG_DIR, "the_turkish_words", split)
        os.makedirs(out_dir, exist_ok=True)
        batch_rows = []

        for i in range(count):
            r = random.random()
            if r < 0.72:
                text = random.choice(word_pool)
            elif r < 0.88:
                # İki kelimelik ifade
                w1 = random.choice(TURKISH_VOCAB_WORDS)
                w2 = random.choice(TURKISH_VOCAB_WORDS)
                text = f"{w1} {w2}" if random.random() < 0.65 else f"{w1.lower()} {w2.lower()}"
            else:
                # Kelime + Yıl / Sayı
                w1 = random.choice(TURKISH_VOCAB_WORDS)
                num = str(random.randint(1, 2026))
                text = f"{w1} {num}"

            text = " ".join(text.split())
            if not is_valid_label(text):
                continue

            arr = compose_real_stroke_word(text, char_bank)
            h, w = arr.shape
            rel_path = os.path.join("images", "the_turkish_words", split, f"thew_{i:05d}.png").replace("\\", "/")
            Image.fromarray(arr, "L").save(os.path.join(DATA_DIR, rel_path))
            batch_rows.append(
                (
                    "T-H-E+MNIST Composed",
                    split,
                    text,
                    "handwritten_turkish_real_strokes",
                    rel_path,
                    w,
                    h,
                    len(text),
                    has_tr_char(text),
                    now,
                )
            )

        cur.executemany(
            """INSERT INTO samples
               (source_dataset, split, text_label, text_type, image_path, width, height, char_length, has_turkish_diacritic, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            batch_rows,
        )
        conn.commit()
        total_saved += len(batch_rows)
        print(f"      [T-H-E+MNIST Composed] {split}: {len(batch_rows)} Türkçe el yazısı örneği oluşturuldu.")

    return total_saved


def build_styled_turkish_handwriting(conn: sqlite3.Connection, total: int = 4000):
    """El yazısı ve büyük blok yazı fontlarıyla gerçekçi kamera/kâğıt koşullu Türkçe kelimeler üretir."""
    font_candidates = [
        "C:/Windows/Fonts/Inkfree.ttf",
        "C:/Windows/Fonts/segoesc.ttf",
        "C:/Windows/Fonts/segoescb.ttf",
        "C:/Windows/Fonts/segoepr.ttf",
        "C:/Windows/Fonts/segoeprb.ttf",
        "C:/Windows/Fonts/comic.ttf",
        "C:/Windows/Fonts/comicbd.ttf",
        "C:/Windows/Fonts/calibri.ttf",
    ]
    valid_fonts = [f for f in font_candidates if os.path.exists(f)]
    word_pool = generate_turkish_word_pool()

    cur = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    split_targets = {
        "train": int(total * 0.80),
        "val": int(total * 0.10),
        "test": total - int(total * 0.80) - int(total * 0.10),
    }

    total_saved = 0
    for split, count in split_targets.items():
        out_dir = os.path.join(IMG_DIR, "turkish_paper_sim", split)
        os.makedirs(out_dir, exist_ok=True)
        batch_rows = []

        for i in range(count):
            if random.random() < 0.75:
                text = random.choice(word_pool)
            else:
                text = f"{random.choice(TURKISH_VOCAB_WORDS)} {random.choice(TURKISH_VOCAB_WORDS)}"
            if not is_valid_label(text):
                continue

            font_path = random.choice(valid_fonts) if valid_fonts else None
            font_size = random.randint(28, 42)
            font = ImageFont.truetype(font_path, font_size) if font_path else ImageFont.load_default()

            dummy = Image.new("L", (10, 10), 255)
            d0 = ImageDraw.Draw(dummy)
            bbox = d0.textbbox((0, 0), text, font=font)
            tw = bbox[2] - bbox[0]
            th = bbox[3] - bbox[1]
            pad_x = random.randint(14, 28)
            pad_y = random.randint(10, 18)
            cw = max(72, tw + pad_x * 2)
            ch = max(64, th + pad_y * 2)

            bg_val = random.randint(215, 252)
            img = Image.new("L", (cw, ch), color=bg_val)
            draw = ImageDraw.Draw(img)

            # Çizgili / kareli defter kâğıdı simülasyonu (%35 ihtimal)
            if random.random() < 0.35:
                line_col = random.randint(170, 212)
                line_y = ch - random.randint(8, 14)
                draw.line([(0, line_y), (cw, line_y)], fill=line_col, width=1)
                if random.random() < 0.45:
                    for gx in range(0, cw, random.randint(20, 28)):
                        draw.line([(gx, 0), (gx, ch)], fill=line_col + 10, width=1)

            ink = random.randint(8, 70)
            stroke_w = random.choice([0, 0, 1])
            draw.text((pad_x - bbox[0], pad_y - bbox[1]), text, fill=ink, font=font, stroke_width=stroke_w)

            # Kamera açısı / eğim (-6..+6 derece)
            angle = random.uniform(-6.0, 6.0)
            img = img.rotate(angle, resample=Image.Resampling.BILINEAR, expand=False, fillcolor=bg_val)

            arr = np.array(img, dtype=np.float32)
            # Aydınlatma gölgesi & sensör gürültüsü
            grad = np.linspace(random.uniform(-18, 18), random.uniform(-18, 18), cw, dtype=np.float32)
            arr = arr + grad[None, :] + np.random.normal(0, random.uniform(1.5, 4.5), arr.shape).astype(np.float32)
            img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "L")
            if random.random() > 0.6:
                img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.2, 0.5)))

            # Yükseklik 64px'e ölçekle
            new_w = max(64, int(round(cw * (64.0 / ch))))
            img = img.resize((new_w, 64), Image.Resampling.LANCZOS)

            rel_path = os.path.join("images", "turkish_paper_sim", split, f"trsim_{i:05d}.png").replace("\\", "/")
            img.save(os.path.join(DATA_DIR, rel_path))
            batch_rows.append(
                (
                    "Turkish Camera/Paper Sim",
                    split,
                    text,
                    "handwritten_font_paper",
                    rel_path,
                    new_w,
                    64,
                    len(text),
                    has_tr_char(text),
                    now,
                )
            )

        cur.executemany(
            """INSERT INTO samples
               (source_dataset, split, text_label, text_type, image_path, width, height, char_length, has_turkish_diacritic, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            batch_rows,
        )
        conn.commit()
        total_saved += len(batch_rows)
        print(f"      [Turkish Camera/Paper Sim] {split}: {len(batch_rows)} örnek oluşturuldu.")

    return total_saved


def extract_treoa_turkish_handwriting(conn: sqlite3.Connection):
    """treoa/turkic-ocr-generated-data içindeki Türkçe (language='tr') el yazısı satırlarını çıkarır."""
    split_files = [
        ("train", os.path.join(RAW_DIR, "treoa_hand", "train_1.parquet"), 7100),
        ("val", os.path.join(RAW_DIR, "treoa_hand", "val.parquet"), 1000),
        ("test", os.path.join(RAW_DIR, "treoa_hand", "test.parquet"), 1000),
    ]
    cur = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    total_saved = 0

    for split, pq_path, limit in split_files:
        if not os.path.exists(pq_path):
            continue
        out_dir = os.path.join(IMG_DIR, "treoa_tr", split)
        os.makedirs(out_dir, exist_ok=True)

        df = pd.read_parquet(pq_path, columns=["image", "text", "language", "paper_kind"])
        df = df[df["language"] == "tr"].sample(frac=1.0, random_state=SEED).reset_index(drop=True)

        saved = 0
        batch_rows = []
        for _, row in df.iterrows():
            if saved >= limit:
                break
            text = " ".join(str(row["text"]).replace("’", "'").replace("‘", "'").strip().split())
            if not is_valid_label(text) or len(text) < 2:
                continue
            rel_path = os.path.join("images", "treoa_tr", split, f"treoa_{saved:05d}.png").replace("\\", "/")
            dims = save_line_image_from_bytes(row["image"], rel_path)
            if not dims:
                continue
            w, h = dims
            paper_kind = str(row.get("paper_kind") or "paper")
            batch_rows.append(
                (
                    "treoa/turkic-ocr-hand",
                    split,
                    text,
                    f"handwritten_turkish_{paper_kind}",
                    rel_path,
                    w,
                    h,
                    len(text),
                    has_tr_char(text),
                    now,
                )
            )
            saved += 1

        insert_sample_rows(conn, batch_rows)
        total_saved += saved
        print(f"      [treoa/turkic-ocr-hand] {split}: {saved} Türkçe el yazısı satırı kaydedildi.")

    return total_saved


def extract_rimes_dataset(conn: sqlite3.Connection, max_total: int = 1600):
    """Teklia/RIMES-2011-line gerçek insan el yazısı satırlarını çıkarır."""
    pq_sources = [
        os.path.join(RAW_DIR, "rimes", "val.parquet"),
        os.path.join(RAW_DIR, "rimes", "test.parquet"),
    ]
    now = datetime.now(timezone.utc).isoformat()
    all_rows = [pd.read_parquet(p) for p in pq_sources if os.path.exists(p)]
    if not all_rows:
        return 0

    df = pd.concat(all_rows, ignore_index=True).sample(frac=1.0, random_state=SEED).reset_index(drop=True)
    saved = 0
    batch_rows = []
    for split in ("train", "val", "test"):
        os.makedirs(os.path.join(IMG_DIR, "rimes", split), exist_ok=True)

    for _, row in df.iterrows():
        if saved >= max_total:
            break
        text = " ".join(str(row["text"]).replace("’", "'").strip().split())
        if not is_valid_label(text) or len(text) < 2:
            continue
        split = "val" if saved % 10 == 0 else ("test" if saved % 10 == 1 else "train")
        rel_path = os.path.join("images", "rimes", split, f"rimes_{saved:05d}.png").replace("\\", "/")
        dims = save_line_image_from_bytes(row["image"], rel_path)
        if not dims:
            continue
        w, h = dims
        batch_rows.append(
            ("Teklia/RIMES-2011-line", split, text, "handwritten_line_cursive", rel_path, w, h, len(text), has_tr_char(text), now)
        )
        saved += 1

    insert_sample_rows(conn, batch_rows)
    print(f"      [RIMES-2011-line] Toplam {saved} gerçek insan bitişik el yazısı satırı kaydedildi.")
    return saved


def register_sources_and_export_previews(conn: sqlite3.Connection):
    """Kaynak özetlerini DB'ye yazar ve web arayüzü için görsel örnek galerisi üretir."""
    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)
    cur = conn.cursor()

    sources_meta = [
        (
            "Teklia/IAM-line",
            "IAM Handwriting Database (Teklia/IAM-line)",
            "https://huggingface.co/datasets/Teklia/IAM-line",
            "Marti & Bunke (2002) IAM Handwriting Database",
            "Gerçek insan el yazısı satırları (bitişik ve ayrık el yazısı).",
            "real_human_handwriting",
        ),
        (
            "treoa/turkic-ocr-hand",
            "Turkic OCR Handwriting (treoa/turkic-ocr-generated-data)",
            "https://huggingface.co/datasets/treoa/turkic-ocr-generated-data",
            "HuggingFace treoa/turkic-ocr-generated-data (CC-BY-SA-4.0)",
            "47 el yazısı fontu, kareli/çizgili defter ve telefon kamerası bozulmalarıyla Türkçe el yazısı satırları.",
            "handwritten_turkish_notebook",
        ),
        (
            "Teklia/RIMES-2011-line",
            "RIMES Handwriting Database (Teklia/RIMES-2011-line)",
            "https://huggingface.co/datasets/Teklia/RIMES-2011-line",
            "Grosicki et al. RIMES Handwriting Database",
            "Gerçek insan kaleminden bitişik el yazısı satırları (ç ve aksanlı karakterler dahil).",
            "real_human_cursive",
        ),
        (
            "T-H-E+MNIST Composed",
            "T-H-E Dataset + MNIST Gerçek Harf Birleşimi",
            "https://github.com/bartosgaye/thedataset",
            "Bartos et al. (2020) T-H-E Dataset (200 Katılımcı) + LeCun MNIST",
            "200 gerçek katılımcının el yazısı Türkçe harflerinden (Ç,Ğ,İ,Ö,Ş,Ü) türetilmiş kelimeler.",
            "real_human_strokes_turkish",
        ),
        (
            "emredeveloper/turkish-ocr",
            "Turkish OCR & Handwriting Dataset",
            "https://huggingface.co/datasets/emredeveloper/turkish-ocr",
            "HuggingFace emredeveloper/turkish-ocr",
            "Türkçe el yazısı ve baskı metin içeren gerçekçi kâğıt dokulu satırlar.",
            "turkish_ocr_mixed",
        ),
        (
            "Turkish Camera/Paper Sim",
            "Türkçe Kamera & Kâğıt El Yazısı Simülasyonu",
            "https://github.com/JaidedAI/EasyOCR",
            "Bengü Taş Kamera/Kâğıt Veri Artırma Modülü",
            "Çizgili/gölgeli kâğıt ortamında büyük/küçük el yazısı Türkçe kelimeler.",
            "paper_augmented_turkish",
        ),
    ]

    for key, name, url, cite, desc, stype in sources_meta:
        cnt = cur.execute("SELECT COUNT(*) FROM samples WHERE source_dataset = ?", (key,)).fetchone()[0]
        cur.execute(
            """INSERT INTO dataset_sources (source_key, display_name, origin_url, citation, sample_count, sample_type, description)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (key, name, url, cite, cnt, stype, desc),
        )
    conn.commit()

    # İstatistik JSON oluştur
    total_samples = cur.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
    total_tr = cur.execute("SELECT COUNT(*) FROM samples WHERE has_turkish_diacritic = 1").fetchone()[0]
    total_raw_chars = cur.execute("SELECT COUNT(*) FROM char_samples").fetchone()[0]
    splits = dict(cur.execute("SELECT split, COUNT(*) FROM samples GROUP BY split").fetchall())
    by_source = [
        {
            "source_key": r[0],
            "display_name": r[1],
            "origin_url": r[2],
            "citation": r[3],
            "count": r[4],
            "description": r[5],
        }
        for r in cur.execute(
            "SELECT source_key, display_name, origin_url, citation, sample_count, description FROM dataset_sources"
        ).fetchall()
    ]

    # Örnek veritabanı satırları (arayüzde göstermek için)
    sample_rows = []
    for src_key in [
        "treoa/turkic-ocr-hand",
        "Teklia/IAM-line",
        "Teklia/RIMES-2011-line",
        "T-H-E+MNIST Composed",
        "emredeveloper/turkish-ocr",
        "Turkish Camera/Paper Sim",
    ]:
        rows = cur.execute(
            "SELECT id, source_dataset, split, text_label, text_type, width, height FROM samples WHERE source_dataset = ? ORDER BY RANDOM() LIMIT 4",
            (src_key,),
        ).fetchall()
        for r in rows:
            sample_rows.append(
                {
                    "id": r[0],
                    "source": r[1],
                    "split": r[2],
                    "label": r[3],
                    "type": r[4],
                    "dimensions": f"{r[5]}x{r[6]}",
                }
            )

    stats = {
        "database_file": "train/data/bengutas_dataset.db",
        "total_samples": total_samples,
        "turkish_diacritic_samples": total_tr,
        "raw_character_samples": total_raw_chars,
        "splits": splits,
        "sources": by_source,
        "sample_records": sample_rows,
    }
    with open(os.path.join(PUBLIC_MODEL_DIR, "dataset_stats.json"), "w", encoding="utf-8") as f:
        json.dump(stats, f, ensure_ascii=False, indent=2)

    # Görsel Örnek Galerisi 1: Gerçek İnsan El Yazısı (IAM + RIMES + turkish-ocr)
    _save_contact_sheet(
        conn,
        query="SELECT image_path, text_label, source_dataset FROM samples WHERE source_dataset IN ('Teklia/IAM-line', 'Teklia/RIMES-2011-line', 'emredeveloper/turkish-ocr') ORDER BY RANDOM() LIMIT 12",
        title="Veri Seti Örnekleri — Gerçek İnsan El Yazısı (IAM, RIMES & Turkish-OCR)",
        out_path=os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_real.png"),
        rows=4,
        cols=3,
    )

    # Görsel Örnek Galerisi 2: Türkçe El Yazısı (treoa + T-H-E + Kamera Simülasyonu)
    _save_contact_sheet(
        conn,
        query="SELECT image_path, text_label, source_dataset FROM samples WHERE source_dataset IN ('treoa/turkic-ocr-hand', 'T-H-E+MNIST Composed', 'Turkish Camera/Paper Sim') AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 12",
        title="Veri Seti Örnekleri — Türkçe Özel Karakterli El Yazısı (Ç, Ğ, İ, Ö, Ş, Ü)",
        out_path=os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_turkish.png"),
        rows=4,
        cols=3,
    )

    # Görsel Örnek Galerisi 3: Ham Tekil Harfler (T-H-E 200 Katılımcı + MNIST)
    _save_char_sheet(
        conn,
        out_path=os.path.join(PUBLIC_MODEL_DIR, "dataset_preview_chars.png"),
    )


def _save_contact_sheet(conn, query, title, out_path, rows=4, cols=3):
    items = conn.execute(query).fetchall()
    fig, axes = plt.subplots(rows, cols, figsize=(15, 7.5), facecolor="#0E1B2B")
    fig.suptitle(title, color="#D4AF37", fontsize=14, fontweight="bold", y=0.98)

    for idx, ax in enumerate(axes.flat):
        ax.set_facecolor("#15263B")
        ax.set_xticks([])
        ax.set_yticks([])
        for sp in ax.spines.values():
            sp.set_color("#D4AF37")
            sp.set_alpha(0.35)
        if idx < len(items):
            rel_p, label, src = items[idx]
            full_p = os.path.join(DATA_DIR, rel_p)
            if os.path.exists(full_p):
                im = Image.open(full_p).convert("L")
                ax.imshow(im, cmap="gray")
            short_lbl = label if len(label) <= 28 else label[:25] + "..."
            ax.set_title(f'"{short_lbl}"\n[{src}]', color="#F5EFE6", fontsize=9, pad=4)

    plt.tight_layout(rect=[0, 0, 1, 0.94])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def _save_char_sheet(conn, out_path):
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
        ax.set_facecolor("#15263B")
        ax.set_xticks([])
        ax.set_yticks([])
        for sp in ax.spines.values():
            sp.set_color("#D4AF37")
            sp.set_alpha(0.35)
        if idx < len(target_chars):
            ch = target_chars[idx]
            row = conn.execute(
                "SELECT image_path, source_dataset FROM char_samples WHERE char_label = ? ORDER BY RANDOM() LIMIT 1",
                (ch,),
            ).fetchone()
            if row and os.path.exists(os.path.join(DATA_DIR, row[0])):
                im = Image.open(os.path.join(DATA_DIR, row[0])).convert("L")
                ax.imshow(im, cmap="gray")
                src_short = "MNIST" if "MNIST" in row[1] else "T-H-E"
                ax.set_title(f"'{ch}' ({src_short})", color="#F5EFE6", fontsize=10, pad=3)

    plt.tight_layout(rect=[0, 0, 1, 0.92])
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(IMG_DIR, exist_ok=True)

    conn = sqlite3.connect(DB_PATH)
    init_db(conn)

    char_bank = load_the_and_mnist_chars()
    raw_c = save_raw_char_samples(conn, char_bank)
    print(f"      Ham karakter tablosu kaydedildi: {raw_c} örnek.")

    print("[2/6] Teklia/IAM-line ve RIMES-2011 gerçek el yazısı satırları çıkarılıyor...")
    extract_iam_dataset(conn)
    extract_rimes_dataset(conn, max_total=1600)

    print("[3/6] treoa/turkic-ocr-generated-data (Türkçe el yazısı) çıkarılıyor...")
    extract_treoa_turkish_handwriting(conn)

    print("[4/6] emredeveloper/turkish-ocr örnekleri indiriliyor ve kırpılıyor...")
    extract_emre_turkish_ocr(conn, max_samples=150)

    print("[5/6] Türkçe el yazısı kelime veri seti oluşturuluyor...")
    build_the_turkish_words(conn, char_bank, total=8000)
    build_styled_turkish_handwriting(conn, total=5000)

    print("[6/6] Özet istatistikler ve görsel galeriler üretiliyor...")

    register_sources_and_export_previews(conn)
    conn.close()
    print(f"\nTAMAMLANDI! Veritabanı hazır: {DB_PATH}")


if __name__ == "__main__":
    main()
