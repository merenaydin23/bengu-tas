# `backend/fine_tune` (Pasif Arşiv — Transfer Learning)

Bu klasör, daha önce EasyOCR `latin_g2.pth` ön-eğitimli ağırlıkları üzerine Transfer Learning (Fine-Tuning) ile eğitilmiş önceki modeli ve eğitim kodlarını **pasif arşiv** olarak saklar.

Canlı web uygulaması (`frontend/`) artık bu klasördeki modeli **kullanmaz**; aktif olarak `backend/my_model/` altında **%100 sıfırdan (`from scratch`)** eğitilen modeli kullanır.
