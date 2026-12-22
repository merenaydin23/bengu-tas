"""
===============================================================================
Bengü Taş (Arşiv / Pasif Fine-Tune Klasörü) — Konfigürasyon Modülü
-------------------------------------------------------------------------------
Not: Pasif fine-tune deneyinin yollarını ve sabitlerini tutar; aktif modelden
(backend/my_model) tamamen yalıtılmıştır.
===============================================================================
"""

import os

BENGU_ML_DIR = os.path.dirname(os.path.abspath(__file__))
TRAIN_DIR = os.path.dirname(BENGU_ML_DIR)
PROJECT_ROOT = os.path.dirname(os.path.dirname(TRAIN_DIR))

DATA_DIR = os.path.join(TRAIN_DIR, "data")
RAW_DIR = os.path.join(DATA_DIR, "raw")
IMG_DIR = os.path.join(DATA_DIR, "images")
DB_PATH = os.path.join(DATA_DIR, "bengutas_dataset.db")

PRETRAINED_DIR = os.path.join(TRAIN_DIR, "pretrained")
PRETRAINED_PATH = os.path.join(PRETRAINED_DIR, "latin_g2.pth")
BEST_WEIGHTS_PATH = os.path.join(TRAIN_DIR, "bengu_crnn.pt")

REPORTS_DIR = os.path.join(TRAIN_DIR, "reports")
# Pasif arşiv: frontend/public/model üzerine yazmaz, kendi klasöründe saklar
PUBLIC_MODEL_DIR = os.path.join(TRAIN_DIR, "model")
ONNX_PATH = os.path.join(PUBLIC_MODEL_DIR, "bengu_crnn.onnx")
VOCAB_PATH = os.path.join(PUBLIC_MODEL_DIR, "vocab.json")

SEED = 42
IMG_H = 64
MIN_W = 64
MAX_W = 448

# EasyOCR v1.3 latin_g2 resmi karakter listesi (351 karakter + 1 [blank] = 352 sınıf)
LATIN_G2_CHARACTERS = (
    " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
    "ªÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ"
    "ĀāĂăĄąĆćČčĎďĐđĒēĖėĘęĚěĞğĨĩĪīĮįİıĶķĹĺĻļĽľŁłŃńŅņŇňŒœŔŕŘřŚśŞşŠšŤťŨũŪūŮůŲųŸŹźŻżŽž"
    "ƏƠơƯưȘșȚțə̇ḌḍḶḷṀṁṂṃṄṅṆṇṬṭẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặẸẹẺẻẼẽẾếỀềỂểỄễỆệỈỉỊịỌọỎỏỐốỒồỔổỖỗỘộ"
    "ỚớỜờỞởỠỡỢợỤụỦủỨứỪừỬửỮữỰựỲỳỴỵỶỷỸỹ€"
)

# Bengü Taş Türkçe Odaklı CTC Karakter Kümesi (83 token: [blank] + 82 karakter)
TURKISH_CHARACTERS = (
    " 0123456789"
    "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZQWX"
    "abcçdefgğhıijklmnoöprsştuüvyzqwx"
    ".,'-:!?"
)
TURKISH_VOCAB = ["[blank]"] + list(TURKISH_CHARACTERS)
TURKISH_SPECIAL = set("ÇĞİÖŞÜçğıöşü")

# T-H-E Dataset (bartosgaye/thedataset) resmi etiket haritası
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
    "TÜRK", "TENGRİ", "BİLGE", "KAĞAN", "KÜL", "TİGİN", "BENGÜ", "TAŞ",
    "GÖKTÜRK", "ORHUN", "OĞUZ", "ÖTÜKEN", "TÜRKİYE", "BOZKURT", "İLTERİŞ",
    "TONYUKUK", "KUTLUG", "ALP", "ER", "KAGAN", "TÜRKLÜK", "ALTAY", "ERGENEKON",
    "ATALARIMIZ", "YAZIT", "DAMGA", "TÖRE", "VATAN", "BAYRAK", "YURT", "MİLLET",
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

DATASET_SOURCES_META = [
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
