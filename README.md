<div align="center">

# 🏛️ Bengü Taş (Orhun OCR & Göktürkçe Çeviri Sistemi)

<p align="center">
  <strong>«Elinle yaz, atalarının yazısıyla oku.»</strong><br>
  <em>Kâğıda yazdığınız Türkçe el yazısını kamerayla tarayıp sıfırdan (from scratch) eğitilmiş BengüCRNN modeliyle okuyan ve anında Göktürk (Orhun) alfabesine dönüştüren, %100 sunucusuz web uygulaması.</em>
</p>

[![Live App](https://img.shields.io/badge/Canlı_Uygulama-GitHub_Pages-0E74CC?style=for-the-badge)](https://merenaydin23.github.io/bengu-tas/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
[![PyTorch](https://img.shields.io/badge/PyTorch-Apple_M5_MPS-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)](https://pytorch.org/)
[![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-WebAssembly-005CED?style=for-the-badge&logo=onnx&logoColor=white)](https://onnxruntime.ai/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)

</div>

---

## 📁 Proje Klasör Yapısı

```text
bengu-tas/
├── frontend/                   # React + TypeScript + Tailwind + Vite + PWA istemci uygulaması
│   ├── src/                    # Clean Architecture (domain, application, infrastructure, components, pages)
│   ├── public/model/           # Aktif %100 sıfırdan eğitilmiş BengüCRNN ONNX modeli & raporlar
│   ├── public/ort/             # Hafifletilmiş ONNX Runtime WebAssembly çekirdeği
│   └── vite.config.ts          # İsteğe bağlı önbellekli (runtimeCaching) PWA yapılandırması
├── backend/
│   ├── my_model/               # AKTİF: %100 Sıfırdan (From Scratch) BengüCRNN eğitim & ETL hattı
│   │   ├── bengu_ml/           # BatchNorm-VGG + 2×BiLSTM + CTC (Kaiming/Orthogonal başlangıç)
│   │   ├── build_database.py   # 20.235 örneklik SQLite el yazısı veritabanı kurucu
│   │   ├── train.py            # Apple M5 GPU (MPS) / CUDA / CPU sıfırdan eğitim
│   │   └── export_onnx.py      # ONNX Opset 17 dışa aktarma ve sayısal doğrulama
│   └── fine_tune/              # PASİF ARŞİV: Önceki Transfer Learning (latin_g2) deneyi ve arşivi
├── dosyalar/                   # Ders akademik raporu (.pages, .docx, .pdf)
└── .github/workflows/deploy.yml # Otomatik test, derleme ve GitHub Pages yayını
```

---

## 🧠 Aktif Model: `backend/my_model` (%100 Sıfırdan Eğitim — From Scratch)

* **Mimari:** `BatchNorm-VGGFeatureExtractor (7 Conv)` + `2 × BidirectionalLSTM (256)` + `Linear (83 Türkçe Sınıf) + CTC` (`3.778.355` parametre, `14.42 MB` ONNX)
* **Başlangıç:** Hiçbir ön-eğitimli ağırlık kullanılmadan `Kaiming He` + `Orthogonal` + `Xavier` rastgele ağırlıklarla sıfırdan başlatılmıştır.
* **Veri Seti (`35.939` etiketli görüntü):** `treoa/turkic-ocr-hand` (12.282 — 47 Türkçe el yazısı stili), `T-H-E + MNIST Composed` (9.207), `Turkish Camera/Paper Sim` (8.062 — 24 font), `Teklia/IAM-line` (5.867), `Teklia/RIMES-2011-line` (521).

### 📊 Test Seti Sonuçları (`3.422` Görsel, Apple M5 GPU — 22 Epoch Sıfırdan)

| Veri Kaynağı | Test Görseli | CER (%) | Karakter Doğruluğu | Tam Eşleşme |
|---|---:|---:|---:|---:|
| **Turkish Camera/Paper Sim (24 Font + Rastgele Hece)** | 812 | **%2.00** | **%98.00** | **%90.02** |
| **T-H-E + MNIST Composed (Gerçek Türkçe Harfler)** | 913 | **%2.27** | **%97.73** | **%84.56** |
| **treoa/turkic-ocr-hand (47 Türkçe Defter Stili)** | 907 | **%3.83** | **%96.17** | **%63.62** |
| **Teklia/IAM-line (Gerçek İnsan El Yazısı)** | 750 | **%10.93** | **%89.07** | %9.87 |
| **Teklia/RIMES-2011-line** | 40 | **%20.09** | **%79.91** | %2.50 |
| **Genel Test Toplamı (Türkçe Özel CER: `%3.20`)** | **3.422** | **%6.95** | **%93.05** | **%62.97** |

* **Canlı Kamera & Halüsinasyon Stres Testi:** 35 zorlu senaryoda (büyük 210px, küçük 26px, eğik `±9°`, ince kurşun/mavi kalem, kareli defter, kenar lekesi, kırpılmamış galeri) **32/35 tam eşleşme** ve boş/kırışık/gölgeli yüzeylerde **0/9 halüsinasyon (%0 uydurma)**.

---

## 🚀 Hızlı Çalıştırma

### Frontend (Web / PWA)
```bash
cd frontend
npm install
npm run test
npm run dev
```

### Backend — Aktif Sıfırdan Model (`backend/my_model`)
```bash
cd backend/my_model
python build_database.py
python train.py
python export_onnx.py
```
