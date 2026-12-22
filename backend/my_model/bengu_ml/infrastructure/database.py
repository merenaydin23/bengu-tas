"""
===============================================================================
Bengü Taş (Aktif Sıfırdan Model) — SQLite Veritabanı Deposu (Infrastructure)
-------------------------------------------------------------------------------
Görevi: bengutas_dataset.db içindeki samples, raw_characters ve sources
tablolarını oluşturur, indeksler ve frontend'in kullandığı dataset_stats.json
istatistik dosyasını dışa aktarır.
===============================================================================
"""

import json
import os
import sqlite3

from bengu_ml.config import DATASET_SOURCES_META, DB_PATH, PUBLIC_MODEL_DIR


def init_db(conn: sqlite3.Connection) -> None:
    """Veritabanı tablolarını ve indekslerini oluşturur."""
    conn.executescript(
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


def insert_sample_rows(conn: sqlite3.Connection, batch_rows: list[tuple]) -> None:
    """Örnek satır kayıtlarını samples tablosuna toplu ekler."""
    if not batch_rows:
        return
    conn.executemany(
        """INSERT INTO samples
           (source_dataset, split, text_label, text_type, image_path, width, height, char_length, has_turkish_diacritic, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        batch_rows,
    )
    conn.commit()


def insert_char_samples(conn: sqlite3.Connection, rows: list[tuple]) -> None:
    """Ham karakter kayıtlarını char_samples tablosuna ekler."""
    if not rows:
        return
    conn.executemany(
        "INSERT INTO char_samples (source_dataset, char_label, image_path, writer_note) VALUES (?, ?, ?, ?)",
        rows,
    )
    conn.commit()


def register_sources_and_stats(conn: sqlite3.Connection) -> None:
    """Veri kaynak özetlerini DB'ye işler ve public/model/dataset_stats.json dosyasını üretir."""
    os.makedirs(PUBLIC_MODEL_DIR, exist_ok=True)
    cur = conn.cursor()

    for key, name, url, cite, desc, stype in DATASET_SOURCES_META:
        cnt = cur.execute("SELECT COUNT(*) FROM samples WHERE source_dataset = ?", (key,)).fetchone()[0]
        cur.execute(
            """INSERT INTO dataset_sources (source_key, display_name, origin_url, citation, sample_count, sample_type, description)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (key, name, url, cite, cnt, stype, desc),
        )
    conn.commit()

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

    sample_rows = []
    for src_key, *_ in DATASET_SOURCES_META:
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
        "database_file": "backend/my_model/data/bengutas_dataset.db",
        "total_samples": total_samples,
        "turkish_diacritic_samples": total_tr,
        "raw_character_samples": total_raw_chars,
        "splits": splits,
        "sources": by_source,
        "sample_records": sample_rows,
    }
    with open(os.path.join(PUBLIC_MODEL_DIR, "dataset_stats.json"), "w", encoding="utf-8") as f:
        json.dump(stats, f, ensure_ascii=False, indent=2)


def fetch_split_records(db_path: str = DB_PATH, split: str = "train") -> list[tuple]:
    """Belirli bir veri ayrımına (train/val/test) ait satırları döner."""
    conn = sqlite3.connect(db_path)
    rows = conn.execute(
        """SELECT id, source_dataset, text_label, image_path, has_turkish_diacritic
           FROM samples WHERE split = ? ORDER BY id""",
        (split,),
    ).fetchall()
    conn.close()
    return rows


def fetch_showcase_test_samples(db_path: str = DB_PATH) -> list[tuple]:
    """Önce/Sonra karşılaştırma görseli için dengeli test örnekleri çeker."""
    conn = sqlite3.connect(db_path)
    rows = []
    queries = [
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset = 'treoa/turkic-ocr-hand' AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 3",
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset = 'T-H-E+MNIST Composed' AND has_turkish_diacritic = 1 ORDER BY RANDOM() LIMIT 3",
        "SELECT id, source_dataset, text_label, image_path FROM samples WHERE split = 'test' AND source_dataset IN ('Teklia/IAM-line', 'Turkish Camera/Paper Sim') ORDER BY RANDOM() LIMIT 3",
    ]
    for q in queries:
        rows.extend(conn.execute(q).fetchall())
    conn.close()
    return rows
