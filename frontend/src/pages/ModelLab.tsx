/**
 * ============================================================================
 * Bengü Taş — Yapay Zekâ Model & Veri Seti Laboratuvarı Sayfası (Page)
 * ----------------------------------------------------------------------------
 * Görevi: Sıfırdan eğitilmiş BengüCRNN (22 Epoch / 35.939 görsel) eğitim
 * eğrilerini, kaynak bazlı test metriklerini, veri seti dağılımını ve gerçek
 * test tahmin galerisini etkileşimli olarak sunar.
 * ============================================================================
 */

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
import { PageHeader } from '../components/common/PageHeader'
import { SegmentedControl } from '../components/common/SegmentedControl'
import { DatasetStatsData, TrainingHistoryData } from '../domain/model/telemetry'
import { loadModelTelemetry } from '../application/model/get-model-telemetry'
import { getAppRootUrl } from '../infrastructure/utils/url'

export const ModelLab: React.FC = () => {
  const rootUrl = getAppRootUrl()
  const [historyData, setHistoryData] = useState<TrainingHistoryData | null>(null)
  const [datasetStats, setDatasetStats] = useState<DatasetStatsData | null>(null)
  const [activeGallery, setActiveGallery] = useState<'real' | 'turkish' | 'chars'>('real')

  useEffect(() => {
    loadModelTelemetry().then(({ history, datasetStats: stats }) => {
      if (history) setHistoryData(history)
      if (stats) setDatasetStats(stats)
    })
  }, [])

  const before = historyData?.test_comparison.before_finetuning
  const after = historyData?.test_comparison.after_finetuning

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10 animate-fade-in">
      <PageHeader
        badgeIcon={Brain}
        badgeText="Sıfırdan Eğitim (From Scratch) · SQLite Veri Seti"
        title="BengüCRNN Model & Veri Laboratuvarı"
        subtitle="Hiçbir ön-eğitimli ağırlık kullanılmadan; Kaiming/Orthogonal rastgele başlangıç ağırlıklarıyla 20.000+ etiketli el yazısı örneği üzerinde Apple M5 GPU (MPS) ile sıfırdan eğitilmiş özel Türkçe CRNN (BatchNorm-VGG + 2×BiLSTM + CTC) modelidir."
      />

      {/* Üst Özet Kartları */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StoneCard variant="gold" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>Aktif Model (backend/my_model)</span>
            <GitBranch className="w-4 h-4 text-gold" />
          </div>
          <div className="font-serif text-lg font-bold text-stone-sand">
            BengüCRNN (Sıfırdan)
          </div>
          <p className="text-xs text-stone-medium">
            BN-VGG + 2×BiLSTM + CTC ({historyData ? (historyData.base_model.parameters / 1e6).toFixed(2) : '3.78'}M param · 14.4 MB ONNX)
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
            Epoch 0 rastgele başlangıçtan itibaren Ç, Ğ, İ, Ö, Ş, Ü öğrenimi
          </p>
        </StoneCard>

        <StoneCard variant="default" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-stone-medium">
            <span>SQLite Veritabanı</span>
            <Database className="w-4 h-4 text-gold" />
          </div>
          <div className="font-serif text-2xl font-extrabold text-stone-sand">
            {datasetStats ? datasetStats.total_samples.toLocaleString('tr-TR') : '20.235'}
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
            {historyData?.training_config.gpu_name || 'Apple M5 GPU (MPS)'}
          </div>
          <p className="text-xs text-stone-medium">
            {historyData?.training_config.epochs || 16} Epoch · {historyData?.training_config.duration_seconds || '—'} sn ({historyData?.training_config.device?.toUpperCase() || 'MPS'})
          </p>
        </StoneCard>
      </div>

      {/* 1. Önce vs Sonra Test Başarımı & Mimari */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <StoneCard variant="default" className="space-y-4">
          <h2 className="font-serif text-xl font-bold text-stone-sand flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-gold" />
            <span>Eğitim Öncesi vs Sonrası (Test Seti: {historyData?.training_config.test_samples || 2901} Görsel)</span>
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1">
              <div className="text-rose-700 dark:text-rose-300 font-semibold">Önce: Rastgele Başlangıç (Epoch 0)</div>
              <div className="text-stone-medium">Genel CER: <strong className="text-stone-sand">%{before?.cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Türkçe CER: <strong className="text-stone-sand">%{before?.tr_cer ?? '—'}</strong></div>
              <div className="text-stone-medium">Tam Eşleşme: <strong className="text-stone-sand">%{before?.exact_acc ?? '—'}</strong></div>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1">
              <div className="text-emerald-700 dark:text-emerald-300 font-semibold">Sonra: Sıfırdan Eğitilmiş BengüCRNN</div>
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
            <span>Sıfırdan Eğitim Mimarisi (backend/my_model)</span>
          </h2>
          <ul className="space-y-2.5 text-xs text-stone-medium leading-relaxed">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">1. Tamamen Rastgele Başlangıç:</strong> Hiçbir ön-eğitimli ağırlık kullanılmadan 7 konvolüsyon katmanlı <code className="text-gold">BatchNorm-VGG</code> (Kaiming He), 2 katmanlı <code className="text-gold">BiLSTM</code> (Orthogonal) ve 83 sınıflı Türkçe CTC başlığı sıfırdan başlatılmıştır.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">2. OneCycle + Cosine Eğitim Stratejisi:</strong> <code className="text-gold">AdamW</code> + <code className="text-gold">OneCycleLR / CosineAnnealingLR</code>, gradyan kırpma (5.0) ve canlı eğim/parlaklık/gürültü veri artırmasıyla Apple M5 GPU (<code className="text-gold">MPS</code>) üzerinde eğitilmiştir.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                <strong className="text-stone-sand">3. Cihaz İçi ONNX Çıkarımı:</strong> Eğitilen ağırlıklar ONNX Opset 17 formatına aktarılmış, tarayıcı içinde 8-bağlantılı bileşen analizi ve <code className="text-gold">onnxruntime-web/wasm</code> ile %100 sunucusuz çalışmaktadır.
              </span>
            </li>
          </ul>
          <div className="pt-2 flex flex-wrap gap-3 text-xs">
            <a
              href="https://github.com/merenaydin23/bengu-tas"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-navy border border-gold/30 text-gold hover:border-gold transition-colors"
            >
              <span>Bengü Taş GitHub</span>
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
            alt="BengüCRNN Sıfırdan Eğitim Eğrileri"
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
              <code className="text-gold">{datasetStats?.database_file || 'backend/my_model/data/bengutas_dataset.db'}</code> içinde indekslenen gerçek eğitim görsellerinden örnekler.
            </p>
          </div>

          <SegmentedControl
            value={activeGallery}
            onChange={setActiveGallery}
            options={[
              { value: 'real', label: 'IAM & RIMES & Turkish-OCR' },
              { value: 'turkish', label: 'Türkçe El Yazısı' },
              { value: 'chars', label: 'Ham 28×28 Harfler' }
            ]}
            buttonClassName="py-1.5"
          />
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
