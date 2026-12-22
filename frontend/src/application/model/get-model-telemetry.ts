/**
 * ============================================================================
 * Bengü Taş — Model & Veri Seti Telemetri Kullanım Senaryosu (Application Layer)
 * ----------------------------------------------------------------------------
 * Görevi: ModelLab sayfası için training_history.json ve dataset_stats.json
 * verilerini altyapı deposundan (repository) paralel olarak çeker ve sunar.
 * ============================================================================
 */

import { DatasetStatsData, TrainingHistoryData } from '../../domain/model/telemetry'
import { fetchDatasetStats, fetchTrainingHistory } from '../../infrastructure/model/model-telemetry.repository'

export interface ModelTelemetrySnapshot {
  history: TrainingHistoryData | null
  datasetStats: DatasetStatsData | null
}

export async function loadModelTelemetry(): Promise<ModelTelemetrySnapshot> {
  const [history, datasetStats] = await Promise.all([
    fetchTrainingHistory(),
    fetchDatasetStats()
  ])
  return { history, datasetStats }
}
