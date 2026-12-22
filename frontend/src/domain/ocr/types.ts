/**
 * ============================================================================
 * Bengü Taş — OCR Alan Modelleri ve Port Arayüzleri (Domain Layer)
 * ----------------------------------------------------------------------------
 * Görevi: OCR motor tiplerini, canlı ilerleme bildirimlerini, tanıma sonucunu
 * ve altyapı adaptörlerinin uyması gereken ortak sözleşmeleri tanımlar.
 * ============================================================================
 */

export type OcrEngineType = 'bengunet' | 'tesseract'

export interface OcrProgressUpdate {
  status: string
  progress: number // 0 - 100
  message: string
}

export interface OcrWord {
  text: string
  confidence: number
}

export interface OcrResult {
  text: string
  confidence: number // 0 - 100
  lowConfidence: boolean
  words: OcrWord[]
}

export interface BenguNetPrediction {
  text: string
  confidence: number
  charCount: number
  lineCount?: number
}

export interface HandwritingRecognitionOutput {
  text: string
  confidence: number
  engineName: string
  hasInk: boolean
  ocrResult: OcrResult | null
}
