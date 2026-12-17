# 🎓 Bengü Taş — Görüntü İşleme ve Derin Öğrenme Akademik Raporu

**Proje Adı:** Bengü Taş — Türkçe El Yazısı Tanıma ve Göktürkçe Çeviri Sistemi  
**Model Mimarisi:** `BengüCRNN` (`JaidedAI/EasyOCR` `latin_g2.pth` Tabanlı Transfer Learning: VGG + 2× BiLSTM + CTC)  
**Çatı (Framework):** PyTorch `2.14.1+cu126` (RTX 4050 CUDA) $\rightarrow$ ONNX (`14.42 MB`) $\rightarrow$ ONNX Runtime WebAssembly (İstemci Taraflı)

---

## 1. Giriş ve Problem Tanımı

Bu projede amaç; kullanıcının kâğıda yazdığı Türkçe el yazısını (bitişik veya ayrık) web kamerası ya da fotoğraf yükleme yoluyla yakalamak, aydınlatma normalizasyonu, adaptif eşikleme, defter çizgisi bastırma ve eğim düzeltme (auto-deskew) teknikleriyle satırları hizalamak, **GitHub üzerindeki ön-eğitimli bir derin öğrenme modelini gerçek el yazısı veri tabanı üzerinde ince ayar (Fine-Tuning) yaparak** Türkçe el yazısını okumak ve elde edilen metni kural tabanlı Göktürk fonetik motoruyla Orhun alfabesine dönüştürmektir.

Sistem sıfırdan rastgele ağırlıklarla eğitilmemiş; açık kaynaklı **`JaidedAI/EasyOCR` v1.3 (`latin_g2.pth`)** modeli başlangıç noktası alınarak **Transfer Learning** uygulanmıştır.

---

## 2. Veri Seti ve SQLite Veritabanı (`train/data/bengutas_dataset.db`)

Tüm eğitim, doğrulama ve test görselleri disk üzerinde PNG formatında saklanmış ve **`train/data/bengutas_dataset.db`** SQLite veritabanına indekslenmiştir (`train/build_database.py`).

### Veri Kaynakları ve Dağılım

| Veri Kaynağı | Tür / Açıklama | Kayıt Sayısı |
|---|---|---:|
| **treoa/turkic-ocr-hand** (HuggingFace) | 47 farklı el yazısı fontu, kareli/çizgili/boş defter ve telefon kamerası bozulmalarıyla Türkçe el yazısı satırları | 8.175 |
| **T-H-E Dataset + MNIST** (`bartosgaye/thedataset`) | 200 gerçek katılımcının el yazısı harflerinden (`Ç,Ğ,İ,Ö,Ş,Ü`) ve MNIST rakamlarından birleştirilmiş Türkçe kelimeler | 6.776 |
| **Teklia/IAM-line** (HuggingFace) | Gerçek insan el yazısı satırları (bitişik & ayrık el yazısı) | 5.867 |
| **Türkçe Kamera/Kâğıt Simülasyonu** | Çizgili/kareli/gölgeli kâğıt ortamında döndürülmüş el yazısı Türkçe kelime ve ifadeler | 4.386 |
| **Teklia/RIMES-2011-line** (HuggingFace) | Gerçek insan kaleminden bitişik el yazısı satırları | 521 |
| **emredeveloper/turkish-ocr** (HuggingFace) | Kâğıt dokulu Türkçe el yazısı ve baskı metin satırları | 133 |
| **Toplam Satır / Kelime Örneği** | **`samples` tablosu** (`14.307` adedi Türkçe özel karakterli) | **25.858** |
| **Ham Tekil Karakter Bankası** | **`char_samples` tablosu** (28×28 T-H-E & MNIST örnekleri) | **592** |

* **Veri Ayrımı (Split):**
  * **Eğitim Seti (`train`):** 20.289 örnek
  * **Doğrulama Seti (`val`):** 2.714 örnek
  * **Test Seti (`test`):** 2.855 örnek

---

## 3. Ön-Eğitimli Model ve Transfer Learning Mimarisi (`train/bengu_ml/domain/crnn.py`)

Temel alınan **`latin_g2.pth`** modeli 3.777.747 parametreli bir **CRNN (Convolutional Recurrent Neural Network)** mimarisidir:

```
GİRİŞ: [Batch, 1, 64, W]  (Normalize Gri Tonlama Satır Görüntüsü, [-1, 1])
│
├── [FeatureExtraction] VGGFeatureExtractor (1 -> 32 -> 64 -> 128 -> 256 kanal, BatchNorm)
├── [Yükseklik Havuzlama] mean(dim=2) -> [Batch, W', 256] (ONNX dinamik genişlik uyumlu)
├── [SequenceModeling]  2 × BidirectionalLSTM (hidden=256)
└── [Prediction / CTC]  Linear(256 -> 83 Türkçe Odaklı Sınıf) + CTC Loss
```

### Ağırlık Aktarımı (Transfer Learning)
1. **`latin_g2.pth`** kontrol noktasından `FeatureExtraction` (VGG) ve `SequenceModeling` (2× BiLSTM) katmanlarının tamamı birebir yüklenmiştir.
2. 352 sınıflı orijinal `Prediction` katmanından, Türkçe odaklı 83 karakterlik sözlüğe (`[blank]`, boşluk, `0-9`, `A-Z`, `a-z`, `Ç,Ğ,İ,Ö,Ş,Ü,ç,ğ,ı,ö,ş,ü` ve temel noktalama) karşılık gelen **83/83 satırın ağırlıkları birebir kopyalanmıştır**.

---

## 4. İki Aşamalı Eğitim Stratejisi ve Sonuçlar (`train/train.py`)

* **Donanım:** NVIDIA GeForce RTX 4050 Laptop GPU (CUDA + Automatic Mixed Precision)
* **Toplam Süre:** 2.359,3 saniye (15 Epoch, Batch Size = 64)
* **Çevrimiçi Veri Artırma:** Rastgele döndürme ($\pm 3.5^\circ$), eğim (shear $\pm 0.10$), Gaussian bulanıklık, kontrast/parlaklık ve sensör gürültüsü.
* **Aşama 1 (Epoch 1–2):** Alt VGG konvolüsyonları dondurularak `BiLSTM + Prediction` başlığı ısıtıldı.
* **Aşama 2 (Epoch 3–15):** Tüm katmanlar açılarak diferansiyel öğrenme oranlarıyla (`VGG: 1e-4`, `BiLSTM: 2.5e-4`, `Head: 4e-4`) ve `CosineAnnealingLR` ile tam ince ayar yapıldı.

### Epoch 0 (Ham Model) vs Fine-Tuned `BengüCRNN` Test Seti Karşılaştırması (2.855 Örnek)

| Metrik | Önce (Ham GitHub `latin_g2`) | Sonra (`BengüCRNN` Fine-Tuned) | İyileşme |
|---|---:|---:|---|
| **Genel Test CER (Karakter Hatası)** | %42.84 | **%10.11** | **4.2× daha az hata** |
| **Türkçe Özel (`Ç,Ğ,İ,Ö,Ş,Ü`) CER** | %27.62 | **%4.48** | **6.2× daha az hata (%95.52 doğruluk)** |
| **Türkçe Özel Tam Kelime Doğruluğu** | %21.07 | **%72.73** | **+51.66 puan artış** |
| **Genel Test Tam Eşleşme** | %17.72 | **%54.92** | **+37.20 puan artış** |

### Kaynak Bazlı Test Seti Başarımı (`after_finetuning`)

| Veri Kaynağı | Test Örneği | CER (%) | Tam Kelime/Satır Doğruluğu (%) |
|---|---:|---:|---:|
| **Turkish Camera/Paper Sim** | 450 | %0.12 | %99.11 |
| **T-H-E+MNIST Composed** | 682 | %2.79 | %80.94 |
| **treoa/turkic-ocr-hand** | 907 | %5.17 | %58.21 |
| **Teklia/IAM-line** | 750 | %15.29 | %4.67 |
| **emredeveloper/turkish-ocr** | 14 | %17.37 | %42.86 |
| **Teklia/RIMES-2011-line** | 52 | %22.39 | %1.92 |

---

## 5. ONNX Dışa Aktarımı ve Tarayıcı Çıkarımı (`train/export_onnx.py` & Clean Architecture)

* **ONNX Çıktısı:** `public/model/bengu_crnn.onnx` (**14.42 MB**) ve `public/model/vocab.json` (83 token).
* **Sayısal Doğrulama:** Farklı girdi genişliklerinde (`96, 192, 320, 448 px`) PyTorch vs ONNX Runtime maksimum sayısal fark **$2.10 \times 10^{-5}$** olarak doğrulanmıştır.
* **Tarayıcı Pipeline'ı:**
  1. **Ön İşleme ([preprocess.ts](file:///c:/Users/HP/Desktop/Bengü%20Taş/src/infrastructure/ocr/preprocess.ts)):** Bradley-Roth adaptif eşikleme + despeckle ile mürekkep haritası ve integral görüntü tabanlı aydınlatma normalizasyonu ile yumuşak kalem çizgili gri tonlama haritası üretilir.
  2. **Satır Tespiti, Eğim Düzeltme & CTC Çözümleme ([bengu-crnn-onnx.adapter.ts](file:///c:/Users/HP/Desktop/Bengü%20Taş/src/infrastructure/ocr/bengu-crnn-onnx.adapter.ts), [ctc.ts](file:///c:/Users/HP/Desktop/Bengü%20Taş/src/domain/ocr/ctc.ts)):** Tam genişlikli defter çizgileri elenir, satır eğimi ($\pm 7^\circ$) otomatik düzeltilir, `[1, 1, 64, W]` tensörüyle ONNX çıkarımı sonrası **CTC Prefix Beam Search (`beamWidth=6`)** ile çözümlenir.
  3. **Clean Architecture ([recognize-handwriting.ts](file:///c:/Users/HP/Desktop/Bengü%20Taş/src/application/ocr/recognize-handwriting.ts)):** OCR motor orkestrasyonu sunum katmanından ayrılarak uygulama servisi olarak yapılandırılmıştır.
