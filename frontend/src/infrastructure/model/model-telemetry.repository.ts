/**
 * Bengü Taş — Model & Veri Seti Telemetri Deposu (Infrastructure Repository)
 */

import { DatasetStatsData, TrainingHistoryData } from '../../domain/model/telemetry'
import { getAppRootUrl } from '../utils/url'

async function fetchJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const resp = await fetch(url)
    if (!resp.ok) return null
    return (await resp.json()) as T
  } catch {
    return null
  }
}

export async function fetchTrainingHistory(): Promise<TrainingHistoryData | null> {
  const rootUrl = getAppRootUrl()
  return fetchJsonOrNull<TrainingHistoryData>(`${rootUrl}model/training_history.json`)
}

export async function fetchDatasetStats(): Promise<DatasetStatsData | null> {
  const rootUrl = getAppRootUrl()
  return fetchJsonOrNull<DatasetStatsData>(`${rootUrl}model/dataset_stats.json`)
}
