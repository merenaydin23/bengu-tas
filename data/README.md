# Bengü Taş — El Yazısı Veri Seti Klasörü

Bu klasör, **Bengü Taş** projesinde sıfırdan eğitilen **BengüCRNN** (3,78M parametre, 22 Epoch) derin öğrenme modelinin eğitim, doğrulama ve test süreçlerinde kullanılan **35.939 etiketli el yazısı görsellik** veri setinin doğrudan incelenebilir örneklerini, etiket tablosunu ve özet istatistiklerini içerir.

## Klasör İçeriği

| Dosya / Klasör | Açıklama |
|---|---|
| `veri_seti_etiketleri.csv` | Excel / Apple Numbers ile doğrudan açılabilen (UTF-8 Türkçe destekli), 5 kaynaktan dengeli seçilmiş **150 gerçek etiketli kayıt** tablosu. |
| `bengutas_ornek_veri_seti.db` | Tam veritabanıyla birebir aynı şemaya sahip örnek **SQLite** veritabanı (`samples` tablosu + 35.939 tam sayımlı `dataset_ozet` tablosu). |
| `gorseller/` | 5 veri kaynağının her birinden 10'ar adet olmak üzere toplam **50 adet gerçek el yazısı PNG görseli** (alt klasörlere ayrılmış). |
| `veri_seti_onizleme_galerisi.png` | 5 kaynaktan 20 gerçek el yazısı örneğini tek görselde sunan yüksek çözünürlüklü önizleme tablosu. |
| `veri_seti_ozet_istatistik.json` | 35.939 görüntülük tam veri setinin JSON formatındaki istatistiksel dökümü. |

## Tam Veri Seti Dağılımı (35.939 Görüntü)

> **Not:** 35.939 görselin tamamını içeren yerel eğitim veritabanı boyutu nedeniyle GitHub'a yüklenmemiştir; bilgisayarda doğrudan `backend/my_model/data/bengutas_dataset.db` konumunda hazır bulunmaktadır ve `python backend/my_model/build_database.py` komutuyla sıfırdan yeniden üretilebilir.

| Veri Kaynağı | İçerik ve Özellik | Görsel Sayısı | Pay (%) |
|---|---|---:|---:|
| **treoa/turkic-ocr-hand** | 47 Türkçe el yazısı stili, kareli/çizgili defter ve kamera bozulmaları | 12.282 | %34,2 |
| **T-H-E + MNIST Composed** | 200 gerçek katılımcının Türkçe el yazısı harflerinden (Ç,Ğ,İ,Ö,Ş,Ü) türetilen kelimeler | 9.207 | %25,6 |
| **Turkish Camera/Paper Sim** | 24 Türkçe el yazısı fontu, gölgeli/çizgili kâğıt ve silik kalem simülasyonu | 8.062 | %22,4 |
| **Teklia/IAM-line** | Gerçek insan el yazısı satırları (bitişik ve ayrık serbest el yazısı) | 5.867 | %16,3 |
| **Teklia/RIMES-2011-line** | Gerçek insan kaleminden bitişik el yazısı satırları | 521 | %1,4 |
| **Genel Toplam** | **29.226 Eğitim (%81,3) · 3.291 Doğrulama (%9,2) · 3.422 Test (%9,5)** | **35.939** | **%100,0** |

- **Türkçe Özel Karakter (`Ç, Ğ, İ, Ö, Ş, Ü`) İçeren Görsel Sayısı:** `22.801`
- **Ek Ham Karakter Örneği (28×28 px):** `592`
