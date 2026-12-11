"""
Bengü Taş — Eğitim ve Veri Seti Merkezi Konfigürasyonu (Single Source of Truth)
Tüm yollar, hiperparametre sabitleri ve tekrar kullanılabilir yardımcılar burada tanımlanır.
"""

import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BASE_DIR)

DATA_DIR = os.path.join(BASE_DIR, "data")
RAW_DIR = os.path.join(DATA_DIR, "raw")
IMG_DIR = os.path.join(DATA_DIR, "images")
DB_PATH = os.path.join(DATA_DIR, "bengutas_dataset.db")

PRETRAINED_DIR = os.path.join(BASE_DIR, "pretrained")
PRETRAINED_PATH = os.path.join(PRETRAINED_DIR, "latin_g2.pth")
BEST_WEIGHTS_PATH = os.path.join(BASE_DIR, "bengu_crnn.pt")

REPORTS_DIR = os.path.join(BASE_DIR, "reports")
PUBLIC_MODEL_DIR = os.path.join(PROJECT_ROOT, "public", "model")
ONNX_PATH = os.path.join(PUBLIC_MODEL_DIR, "bengu_crnn.onnx")
VOCAB_PATH = os.path.join(PUBLIC_MODEL_DIR, "vocab.json")

SEED = 42
IMG_H = 64
MIN_W = 64
MAX_W = 448
