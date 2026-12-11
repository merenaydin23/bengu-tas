<div align="center">

# 🏛️ Bengü Taş (Orhun OCR & Göktürkçe Çeviri Sistemi)

<p align="center">
  <strong>«Elinle yaz, atalarının yazısıyla oku.»</strong><br>
  <em>Kâğıda yazdığınız Türkçe el yazısını kamerayla tarayıp Transfer Learning ile eğitilmiş BengüCRNN modeliyle okuyan ve anında Göktürk (Orhun) alfabesine dönüştüren, sunucusuz web uygulaması.</em>
</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
[![PyTorch](https://img.shields.io/badge/PyTorch-2.14_CUDA-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)](https://pytorch.org/)
[![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-WebAssembly-005CED?style=for-the-badge&logo=onnx&logoColor=white)](https://onnxruntime.ai/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Turkish CER](https://img.shields.io/badge/Turkish_CER-%254.48-success?style=for-the-badge)](AKADEMIK_RAPOR.md)
[![PWA Ready](https://img.shields.io/badge/PWA-Offline_Ready-0E74CC?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps)

</div>

---

## 📌 Proje Hakkında

**Bengü Taş**, el yazısı Türkçe metinleri kamerayla veya görsel yükleyerek okuyup Türk tarihinin ilk yazılı belgeleri olan **Orhun Yazıtları**'nın alfabesine dönüştüren eğitim ve derin öğrenme uygulamasıdır.

* **🔒 Sıfır Sunucu, %100 Cihaz İçi Gizlilik:** Kamera görüntüsü ve yapay zekâ çıkarımı hiçbir dış sunucuya gönderilmez; tarayıcı içinde **WebAssembly** ile çalışır.
* **🧠 Çift OCR Motoru:**
  1. **BengüCRNN AI (Varsayılan — Transfer Learning):** GitHub `JaidedAI/EasyOCR` (`latin_g2.pth`, VGG + 2× BiLSTM + CTC) ön-eğitimli modeli üzerine **25.858 örneklik** gerçek el yazısı veritabanıyla (`bengutas_dataset.db`) ince ayar yapılmış ve `14.42 MB` ONNX olarak web ortamına aktarılmış model.
  2. **Tesseract.js (Türkçe Sözlük Yedeği):** Çevrimdışı WebAssembly Tesseract v5.1 Türkçe modeli.
* **🗄️ Gerçek Veri Seti & SQLite Veritabanı (`train/data/bengutas_dataset.db`):**
  - **treoa/turkic-ocr-hand** (8.175 Türkçe defter/kamera el yazısı satırı, 47 el yazısı fontu)
  - **T-H-E Dataset + MNIST** (`bartosgaye/thedataset`, 200 gerçek katılımcıdan Türkçe el yazısı harflerle kurulmuş 6.776 kelime)
  - **Teklia/IAM-line** (5.867 gerçek insan el yazısı satırı) & **Teklia/RIMES-2011-line** (521 gerçek bitişik el yazısı satırı)
  - **emredeveloper/turkish-ocr** (133 Türkçe OCR satırı)
  - **Türkçe Kamera/Kâğıt Simülasyonu** (4.386 örnek) + **592 ham 28×28 insan karakteri**
* **📊 Uygulama İçi Model & Veri Laboratuvarı (`#/model`):** Eğitim eğrileri (`Epoch 0` vs `Fine-Tuned`), test metrikleri ve veritabanı örnek görsellerini doğrudan arayüzden inceleyebilirsiniz.

---

## 🧠 Transfer Learning Mimarisi: `BengüCRNN`

```
KAMERA GÖRÜNTÜSÜ
       │
       ▼
[Bradley-Roth Eşikleme + Aydınlatma Normalizasyonu + Defter Çizgisi Filtresi + Eğim Düzeltme]
       │
       ▼ (Her satır için 1 x 64 x W gri tonlama tensör)
┌──────────────────────────────────────────────────────────────┐
│     BengüCRNN (Başlangıç: GitHub EasyOCR latin_g2.pth)       │
├──────────────────────────────────────────────────────────────┤
│ • FeatureExtraction : VGGFeatureExtractor (1 -> 256 kanal)   │
│ • SequenceModeling  : 2 × BidirectionalLSTM (hidden=256)     │
│ • Prediction Head   : Linear(256 -> 83 Türkçe Sınıf) + CTC   │
└──────────────────────────────────────────────────────────────┘
       │
       ▼ (ONNX Runtime WebAssembly + CTC Prefix Beam Search)
TÜRKÇE METİN ("TÜRK")
       │
       ▼ (Fonetik Analiz & Ünlü Uyumu)
GÖKTÜRK YAZISI ("𐱅𐰇𐰼𐰜")
```

### 📊 Test Seti Karşılaştırması (2.855 Örnek, RTX 4050 GPU)

| Metrik | Ham `latin_g2` (Önce) | Fine-Tuned `BengüCRNN` (Sonra) |
|---|---:|---:|
| **Genel Test CER** | %42.84 | **%10.11** |
| **Türkçe Özel (`Ç,Ğ,İ,Ö,Ş,Ü`) CER** | %27.62 | **%4.48** |
| **treoa Türkçe Defter El Yazısı** | %23.06 CER | **%5.17 CER (%58.21 Tam)** |
| **T-H-E+MNIST Gerçek Harfli Kelimeler** | %58.91 CER | **%2.79 CER (%80.94 Tam)** |
| **Turkish Camera/Paper Sim** | %5.00 CER | **%0.12 CER (%99.11 Tam)** |

*(Ayrıntılı mimari, epoch tablosu ve veritabanı şeması için [AKADEMIK_RAPOR.md](AKADEMIK_RAPOR.md) dosyasına bakınız.)*

---

## 🚀 Hızlı Kurulum ve Çalıştırma

### 1. Web Uygulaması
```bash
npm install
npm run test
npm run dev
```

### 2. Veritabanı ve Model Eğitim Pipeline'ı (Opsiyonel)
```bash
# 1. Veri setlerini indir, görselleri çıkar ve SQLite DB'yi kur
python train/build_database.py

# 2. GitHub latin_g2.pth üzerinden Transfer Learning (Fine-Tuning) başlat
python train/train.py

# 3. ONNX formatına aktar ve PyTorch-ONNX tutarlılığını doğrula
python train/export_onnx.py
```

### 3. Üretim Derlemesi
```bash
npm run build
npm run preview
```
