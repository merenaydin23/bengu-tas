/**
 * ============================================================================
 * Bengü Taş — Model Eğitimi ve Veri Seti Telemetri Tipleri (Domain Layer)
 * ----------------------------------------------------------------------------
 * Görevi: training_history.json (epoch geçmişi, CER/WER/Exact) ve dataset_stats.json
 * (veri kaynakları ve bölünmeler) şemalarının TypeScript arayüzlerini tanımlar.
 * ============================================================================
 */

export interface TrainingEpoch {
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

export interface SourceTestMetric {
  count: number
  cer: number
  exact_acc: number
}

export interface TrainingHistoryData {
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

export interface DatasetStatsData {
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
