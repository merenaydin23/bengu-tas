"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — SQLite El Yazısı Veritabanı Oluşturucu (CLI)
-------------------------------------------------------------------------------
Görevi: 5 farklı kaynaktan (treoa/turkic-ocr-hand, T-H-E+MNIST, Türkçe Kamera/
Kâğıt Simülasyonu, Teklia/IAM-line, Teklia/RIMES-2011-line) toplam 35.939
etiketli el yazısı görselini tek bir SQLite veritabanına (bengutas_dataset.db)
aktarır ve frontend/public/model/dataset_stats.json özetini üretir.
===============================================================================
"""

from __future__ import annotations

import os
import random
import sqlite3
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bengu_ml.config import DATA_DIR, DB_PATH, IMG_DIR, SEED
from bengu_ml.infrastructure.database import init_db, register_sources_and_stats
from bengu_ml.infrastructure.etl import (
    build_styled_turkish_handwriting,
    build_the_turkish_words,
    download_raw_datasets,
    extract_emre_turkish_ocr,
    extract_iam_dataset,
    extract_rimes_dataset,
    extract_treoa_turkish_handwriting,
    load_the_and_mnist_chars,
    save_raw_char_samples,
)
from bengu_ml.infrastructure.reporting import export_dataset_previews


def main() -> None:
    """Orchestrate database initialization, ETL steps, stats, and preview export."""
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    random.seed(SEED)
    np.random.seed(SEED)
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(IMG_DIR, exist_ok=True)

    print("🚀 BENGÜ TAŞ — SQLite Eğitim Veritabanı (Clean Architecture ETL)")
    print(f"DB Yolu: {DB_PATH}")

    conn = sqlite3.connect(DB_PATH)
    init_db(conn)

    download_raw_datasets()
    char_bank = load_the_and_mnist_chars()
    save_raw_char_samples(conn, char_bank)
    extract_iam_dataset(conn)
    extract_rimes_dataset(conn)
    extract_treoa_turkish_handwriting(conn)
    extract_emre_turkish_ocr(conn)
    build_the_turkish_words(conn, char_bank)
    build_styled_turkish_handwriting(conn)
    register_sources_and_stats(conn)
    export_dataset_previews(conn)
    conn.close()
    print("✅ Veritabanı pipeline tamamlandı.")


if __name__ == "__main__":
    main()
