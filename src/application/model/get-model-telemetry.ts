/**
 * Bengü Taş — Model Telemetrisi Yükleme Kullanım Senaryosu (Application Layer)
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
