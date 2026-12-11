import React, { useEffect, useState } from 'react'
import {
  Brain,
  Database,
  TrendingDown,
  CheckCircle2,
  Cpu,
  Image as ImageIcon,
  ExternalLink,
  Layers,
  GitBranch,
  Sparkles
} from 'lucide-react'
import { StoneCard } from '../components/common/StoneCard'
import { getAppRootUrl } from '../lib/utils/url'

interface TrainingEpoch {
  epoch: number
  stage: string
  train_loss: number | null
  val_loss: number
  val_cer: number
  val_wer: number
  val_exact_acc: number
  val_tr_cer: number
  val_tr_exact_acc: number
}

interface SourceTestMetric {
  count: number
  cer: number
  exact_acc: number
}

interface TrainingHistoryData {
  base_model: {
    name: string
    repo: string
    weights_url: string
    architecture: string
    parameters: number
  }
  training_config: {
    device: string
    gpu_name: string
    epochs: number
    batch_size: number
    duration_seconds: number
    train_samples: number
    val_samples: number
    test_samples: number
  }
  test_comparison: {
    before_finetuning: {
      cer: number
      tr_cer: number
      exact_acc: number
    }
    after_finetuning: {
      cer: number
      tr_cer: number
      exact_acc: number
      source_metrics: Record<string, SourceTestMetric>
    }
  }
  history: TrainingEpoch[]
}

interface DatasetStatsData {
  database_file: string
  total_samples: number
  turkish_diacritic_samples: number
  raw_character_samples: number
  splits: Record<string, number>
  sources: {
    source_key: string
    display_name: string
    origin_url: string
    citation: string
    count: number
    description: string
  }[]
  sample_records: {
    id: number
    source: string
    split: string
    label: string
    type: string
    dimensions: string
  }[]
}

export const ModelLab: React.FC = () => {
  const rootUrl = getAppRootUrl()
  const [historyData, setHistoryData] = useState<TrainingHistoryData | null>(null)
  const [datasetStats, setDatasetStats] = useState<DatasetStatsData | null>(null)
  const [activeGallery, setActiveGallery] = useState<'real' | 'turkish' | 'chars'>('real')

  useEffect(() => {
    fetch(`${rootUrl}model/training_history.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHistoryData(d))
      .catch(() => {})

    fetch(`${rootUrl}model/dataset_stats.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setDatasetStats(d))
      .catch(() => {})
  }, [rootUrl])

  const before = historyData?.test_comparison.before_finetuning
  const after = historyData?.test_comparison.after_finetuning

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10 animate-fade-in">
      {/* Başlık */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gold/10 border border-gold/30 text-gold text-xs font-semibold">
          <Brain className="w-4 h-4" />
          <span>Transfer Learning · Gerçek Veri Seti & SQLite DB</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-extrabold text-stone-sand">
          BengüCRNN Model & Veri Laboratuvarı
        </h1>
        <p className="text-stone-medium text-sm sm:text-base max-w-3xl mx-auto leading-relaxed">
          Sıfırdan rastgele ağırlıklarla değil; GitHub üzerinde açık kaynak paylaşılan ön-eğitimli{' '}
          <span className="text-gold font-semibold">JaidedAI/EasyOCR (latin_g2.pth)</span> CRNN modeli temel alınarak,
          gerçek insan el yazısı veritabanı üzerinde <span className="text-stone-sand font-semibold">Transfer Learning (Fine-Tuning)</span> ile eğitilmiştir.
        </p>
      </div>

      {/* Üst Özet Kartları */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StoneCard variant="gold" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>Temel GitHub Modeli</span>
            <GitBranch className="w-4 h-4 text-gold" />
          </div>
          <div className="font-serif text-lg font-bold text-stone-sand">
            EasyOCR latin_g2
          </div>
          <p className="text-xs text-stone-medium">
            VGG + 2×BiLSTM + CTC ({historyData ? (historyData.base_model.parameters / 1e6).toFixed(2) : '3.60'}M param · 14.4 MB ONNX)
          </p>
        </StoneCard>

        <StoneCard variant="sky" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>Türkçe Özel Karakter CER</span>
            <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
              %{after ? after.tr_cer : '—'}
            </span>
            <span className="text-xs text-rose-600 dark:text-rose-400 line-through">
              %{before ? before.tr_cer : '—'}
            </span>
          </div>
          <p className="text-xs text-stone-medium">
            Ç, Ğ, İ, Ö, Ş, Ü harflerinde 14.5× hata azalması
          </p>
        </StoneCard>

        <StoneCard variant="default" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>SQLite Veritabanı</span>
            <Database className="w-4 h-4 text-gold" />
          </div>
          <div className="font-serif text-2xl font-extrabold text-stone-sand">
            {datasetStats ? datasetStats.total_samples.toLocaleString('tr-TR') : '16.249'}
          </div>
          <p className="text-xs text-stone-medium">
            +{datasetStats ? datasetStats.raw_character_samples : 592} ham 28×28 insan harfi (<code className="text-gold">bengutas_dataset.db</code>)
          </p>
        </StoneCard>

        <StoneCard variant="crimson" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>Eğitim Donanımı</span>
            <Cpu className="w-4 h-4 text-gold" />
          </div>
          <div className="font-serif text-base font-bold text-stone-sand truncate">
            {historyData?.training_config.gpu_name || 'NVIDIA GeForce RTX 4050'}
          </div>
          <p className="text-xs text-stone-medium">
            {historyData?.training_config.epochs || 12} Epoch · {historyData?.training_config.duration_seconds || 639.3} sn (CUDA AMP)
          </p>
        </StoneCard>
      </div>

      {/* 1. Önce vs Sonra Test Başarımı & Mimari */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <StoneCard variant="default" className="space-y-4">
          <h2 className="font-serif text-xl font-bold text-stone-sand flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-gold" />
            <span>Fine-Tuning Öncesi vs Sonrası (Test Seti: {historyData?.training_config.test_samples || 1790} Görsel)</span>
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1">
              <div className="text-rose-700 dark:text-rose-300 font-semibold">Önce: Ham GitHub Modeli (Epoch 0)</div>
              <div className="text-stone-medium">Genel CER: <strong className="text-stone-sand">%{before?.cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Türkçe CER: <strong className="text-stone-sand">%{before?.tr_cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Tam Eşleşme: <strong className="text-stone-sand">%{before?.exact_acc ?? '—'}</strong></div>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1">
              <div className="text-emerald-700 dark:text-emerald-300 font-semibold">Sonra: Fine-Tuned BengüCRNN</div>
              <div className="text-stone-medium">Genel CER: <strong className="text-emerald-700 dark:text-emerald-300">%{after?.cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Türkçe CER: <strong className="text-emerald-700 dark:text-emerald-300">%{after?.tr_cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Tam Eşleşme: <strong className="text-emerald-700 dark:text-emerald-300">%{after?.exact_acc ?? '—'}</strong></div>
            </div>
          </div>

          {after?.source_metrics && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-semibold text-gold uppercase tracking-wider">
                Veri Kaynağına Göre Test Seti Başarımı
              </div>
              <div className="space-y-2">
                {Object.entries(after.source_metrics).map(([src, m]) => (
                  <div
                    key={src}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-sky-navy/60 border border-gold/15 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-stone-sand">{src}</span>
                      <span className="text-stone-medium ml-2">({m.count} test görseli)</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="text-emerald-700 dark:text-emerald-300">CER: %{m.cer}</span>
                      <span className="text-gold-light">Tam: %{m.exact_acc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </StoneCard>

        <StoneCard variant="default" className="space-y-4">
          <h2 className="font-serif text-xl font-bold text-stone-sand flex items-center gap-2">
            <Layers className="w-5 h-5 text-gold" />
            <span>Transfer Learning Mimari ve Eğitim Stratejisi</span>
          </h2>
          <ul className="space-y-2.5 text-xs text-stone-medium leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">1. Ön-Eğitimli Ağırlık Yükleme:</strong> GitHub <code className="text-gold">JaidedAI/EasyOCR</code> v1.3 sürümündeki <code className="text-gold">latin_g2.pth</code> kontrol noktası indirildi. VGG özellik çıkarıcısı, 2 katmanlı BiLSTM ve Türkçe karakterlere denk gelen 83/83 Prediction satır ağırlıkları birebir aktarıldı.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">2. Aşamalı Fine-Tuning:</strong> İlk 2 epoch&apos;ta alt VGG konvolüsyonları dondurularak BiLSTM + CTC başlığı ısıtıldı; 3–12. epoch&apos;larda tüm ağ diferansiyel öğrenme oranlarıyla (VGG <code className="text-gold">1e-4</code>, BiLSTM <code className="text-gold">2.5e-4</code>, Head <code className="text-gold">4e-4</code>) eğitildi.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">3. Segmentasyonsuz Uçtan Uca Okuma:</strong> Eski harf-harf kesme algoritması yerine tam kelime/satır görüntüsü <code className="text-gold">1×64×W</code> tensörüne alınıp CTC kod çözmeyle doğrudan tarayıcı içinde (<code className="text-gold">onnxruntime-web</code>) çalıştırılır.
              </span>
            </li>
          </ul>
          <div className="pt-2 flex flex-wrap gap-3 text-xs">
            <a
              href="https://github.com/JaidedAI/EasyOCR"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-navy border border-gold/30 text-gold hover:border-gold transition-colors"
            >
              <span>EasyOCR GitHub</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://github.com/bartosgaye/thedataset"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-navy border border-gold/30 text-gold hover:border-gold transition-colors"
            >
              <span>T-H-E Türkçe El Yazısı Dataset</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://huggingface.co/datasets/Teklia/IAM-line"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-navy border border-gold/30 text-gold hover:border-gold transition-colors"
            >
              <span>IAM Handwriting DB</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </StoneCard>
      </div>

      {/* 2. Eğitim Grafiği & Test Önce/Sonra Görseli */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <StoneCard variant="default" className="space-y-3">
          <h3 className="font-serif text-lg font-bold text-stone-sand">
            Eğitim Süreci: Epoch Bazlı CER & CTC Kaybı
          </h3>
          <img
            src={`${rootUrl}model/training_curves.png`}
            alt="BengüCRNN Transfer Learning Eğitim Eğrileri"
            className="w-full rounded-xl border border-gold/25"
          />
        </StoneCard>

        <StoneCard variant="default" className="space-y-3">
          <h3 className="font-serif text-lg font-bold text-stone-sand">
            Gerçek Test Örnekleri: Önce vs Sonra
          </h3>
          <img
            src={`${rootUrl}model/predictions_showcase.png`}
            alt="Test Seti Önce vs Sonra Tahmin Karşılaştırması"
            className="w-full rounded-xl border border-gold/25"
          />
        </StoneCard>
      </div>

      {/* 3. Eğitim Veritabanı Görsel Örnek Galerisi */}
      <StoneCard variant="gold" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-stone-sand flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-gold" />
              <span>Veritabanı Eğitim Resimleri Galerisi (SQLite DB)</span>
            </h2>
            <p className="text-xs text-stone-medium mt-1">
              <code className="text-gold">train/data/bengutas_dataset.db</code> içinde indekslenen gerçek eğitim görsellerinden örnekler.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-sky-dark border border-gold/25 text-xs">
            <button
              onClick={() => setActiveGallery('real')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                activeGallery === 'real' ? 'bg-gold text-white' : 'text-stone-medium hover:text-stone-sand'
              }`}
            >
              IAM & RIMES & Turkish-OCR
            </button>
            <button
              onClick={() => setActiveGallery('turkish')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                activeGallery === 'turkish' ? 'bg-gold text-white' : 'text-stone-medium hover:text-stone-sand'
              }`}
            >
              Türkçe El Yazısı
            </button>
            <button
              onClick={() => setActiveGallery('chars')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
                activeGallery === 'chars' ? 'bg-gold text-white' : 'text-stone-medium hover:text-stone-sand'
              }`}
            >
              Ham 28×28 Harfler
            </button>
          </div>
        </div>

        <div className="rounded-2xl overflow-hidden border border-gold/30 bg-sky-dark">
          {activeGallery === 'real' && (
            <img
              src={`${rootUrl}model/dataset_preview_real.png`}
              alt="Gerçek İnsan El Yazısı Örnekleri"
              className="w-full"
            />
          )}
          {activeGallery === 'turkish' && (
            <img
              src={`${rootUrl}model/dataset_preview_turkish.png`}
              alt="Türkçe Özel Karakterli El Yazısı Örnekleri"
              className="w-full"
            />
          )}
          {activeGallery === 'chars' && (
            <img
              src={`${rootUrl}model/dataset_preview_chars.png`}
              alt="T-H-E ve MNIST Ham Karakter Örnekleri"
              className="w-full"
            />
          )}
        </div>

        {/* Veri Kaynakları ve Örnek SQLite Kayıtları */}
        {datasetStats && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-gold uppercase tracking-wider">
                Veritabanı Kaynak Dağılımı
              </h3>
              <div className="space-y-2">
                {datasetStats.sources.map((s) => (
                  <div
                    key={s.source_key}
                    className="p-3 rounded-xl bg-sky-dark/80 border border-gold/20 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-sand">{s.display_name}</span>
                      <span className="px-2 py-0.5 rounded bg-gold/15 text-gold font-mono font-bold">
                        {s.count.toLocaleString('tr-TR')} görsel
                      </span>
                    </div>
                    <p className="text-stone-medium">{s.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-gold uppercase tracking-wider">
                Örnek SQLite Tablo Kayıtları (samples)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-gold/20 bg-sky-dark/80">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sky-navy/80 text-gold border-b border-gold/20">
                    <tr>
                      <th className="py-2 px-3">ID</th>
                      <th className="py-2 px-3">Kaynak</th>
                      <th className="py-2 px-3">Split</th>
                      <th className="py-2 px-3">Etiket</th>
                      <th className="py-2 px-3">Boyut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold/10 text-stone-medium">
                    {datasetStats.sample_records.slice(0, 10).map((r) => (
                      <tr key={r.id} className="hover:bg-sky-navy/40">
                        <td className="py-1.5 px-3 font-mono text-stone-sand">#{r.id}</td>
                        <td className="py-1.5 px-3 truncate max-w-[130px]">{r.source}</td>
                        <td className="py-1.5 px-3 font-mono text-sky-light">{r.split}</td>
                        <td className="py-1.5 px-3 font-medium text-stone-sand truncate max-w-[160px]">
                          {r.label}
                        </td>
                        <td className="py-1.5 px-3 font-mono">{r.dimensions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </StoneCard>
    </div>
  )
}
