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
* **Veri Seti (`20.235` etiketli görüntü):** `T-H-E + MNIST Composed` (6.776), `Teklia/IAM-line` (5.867), `Turkish Camera/Paper Sim` (5.246), `treoa/turkic-ocr-hand` (1.825 — sıfır-atış değerlendirme), `Teklia/RIMES-2011-line` (521).

### 📊 Test Seti Sonuçları (`2.901` Görsel, Apple M5 GPU — 14 Epoch)

| Veri Kaynağı | Test Görseli | CER (%) | Karakter Doğruluğu | Tam Eşleşme |
|---|---:|---:|---:|---:|
| **Turkish Camera/Paper Sim** | 522 | **%0.46** | **%99.54** | **%97.32** |
| **T-H-E + MNIST Composed (Gerçek Türkçe Harfler)** | 682 | **%1.52** | **%98.48** | **%89.44** |
| **Teklia/IAM-line (Gerçek İnsan El Yazısı)** | 750 | **%11.37** | **%88.63** | %8.93 |
| **Teklia/RIMES-2011-line** | 40 | **%20.24** | **%79.76** | %2.50 |
| **treoa/turkic-ocr-hand (Sıfır-Atış / Zero-Shot)** | 907 | %26.62 | %73.38 | %7.28 |
| **Genel Test Toplamı** | **2.901** | **%15.37** | **%84.63** | **%43.16** |

* **Canlı Kamera & Halüsinasyon Stres Testi:** 24 zorlu senaryoda (büyük/küçük/eğik/mavi kalem/kareli defter/kenar lekesi/kırpılmamış galeri) **21/24 tam eşleşme** ve boş/gürültülü yüzeylerde **0/6 halüsinasyon (%0 uydurma)**.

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
