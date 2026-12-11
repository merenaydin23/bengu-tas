/**
 * Bengü Taş — El Yazısı Tanıma Uygulama Servisi (Clean Architecture Use-Case Katmanı)
 * Sunum bileşenlerini (Translate.tsx) doğrudan ONNX / Tesseract / Ön-İşleme ayrıntılarından ayırır.
 */

import { CropRect, preprocessImage } from './preprocess'
import { runBenguNetOcr } from './bengunet-client'
import { OcrProgressUpdate, OcrResult, PSM, performOcr } from './tesseract-client'

export type OcrEngineType = 'bengunet' | 'tesseract'

export interface HandwritingRecognitionOutput {
  text: string
  confidence: number
  engineName: string
  hasInk: boolean
  ocrResult: OcrResult | null
}

const ROI_CROP: CropRect = { x: 0.04, y: 0.12, width: 0.92, height: 0.76 }
const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 }

/**
 * Tekil kırpma alanı için BengüCRNN (İkili mürekkep haritası + Aydınlatma normalize gri tonlama) çalıştırır.
 */
async function tryCrnnOnCrop(
  canvas: HTMLCanvasElement,
  crop: CropRect
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  const [{ processedCanvas: binaryCanvas, hasInk }, { processedCanvas: grayCanvas }] = await Promise.all([
    preprocessImage(canvas, {
      crop,
      maxDimension: 1600,
      applyThreshold: true,
      adaptive: true,
      autoCropInk: false
    }),
    preprocessImage(canvas, {
      crop,
      maxDimension: 1600,
      applyThreshold: false,
      autoCropInk: false,
      normalizeLighting: true
    })
  ])

  if (!hasInk) {
    return { text: '', confidence: 0, hasInk: false }
  }

  const pred = await runBenguNetOcr(binaryCanvas, grayCanvas)
  return {
    text: pred.text?.trim() || '',
    confidence: pred.confidence,
    hasInk: true
  }
}

/**
 * Tekil kırpma alanı için çoklu PSM modlu Tesseract çalıştırır.
 */
async function tryTesseractOnCrop(
  canvas: HTMLCanvasElement,
  crop: CropRect,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  const { processedCanvas, hasInk } = await preprocessImage(canvas, {
    crop,
    maxDimension: 1800,
    applyThreshold: true,
    adaptive: true,
    autoCropInk: true
  })

  if (!hasInk) {
    return { text: '', confidence: 0, hasInk: false }
  }

  const pass1 = await performOcr(processedCanvas, onProgress, PSM.SINGLE_LINE)
  let text = pass1.text?.trim() || ''
  let confidence = pass1.confidence

  if (!text || confidence < 50) {
    const pass2 = await performOcr(processedCanvas, undefined, PSM.SINGLE_BLOCK)
    if (pass2.text?.trim() && pass2.confidence > confidence) {
      text = pass2.text.trim()
      confidence = pass2.confidence
    }
  }

  return { text, confidence, hasInk: true }
}

/**
 * Seçilen motora göre el yazısı görüntüsünü okur; gerekirse tam kare yedek tarama uygular.
 */
export async function recognizeHandwriting(
  canvas: HTMLCanvasElement,
  engineType: OcrEngineType,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<HandwritingRecognitionOutput> {
  let text = ''
  let confidence = 0
  let hasInk = false
  let engineName = 'BengüCRNN AI (EasyOCR latin_g2 Transfer Learning)'

  if (engineType === 'bengunet') {
    onProgress?.({
      status: 'recognizing',
      progress: 45,
      message: 'BengüCRNN yapay zekâsı el yazısı satırlarını çözümlüyor...'
    })
    try {
      const roiRes = await tryCrnnOnCrop(canvas, ROI_CROP)
      hasInk = roiRes.hasInk
      text = roiRes.text
      confidence = roiRes.confidence

      if (!text) {
        const fullRes = await tryCrnnOnCrop(canvas, FULL_CROP)
        hasInk = hasInk || fullRes.hasInk
        if (fullRes.text) {
          text = fullRes.text
          confidence = fullRes.confidence
        }
      }
    } catch (err) {
      console.warn('BengüCRNN hatası:', err)
    }
  }

  // Tesseract seçildiyse veya BengüCRNN çıktı üretemediyse Tesseract yedeği
  if (!text || engineType === 'tesseract') {
    engineName = 'Tesseract v5.1 (Türkçe Sözlük)'
    onProgress?.({
      status: 'recognizing',
      progress: 55,
      message: 'El yazısı taranıyor (Gölge ve gürültü filtreleme)...'
    })

    const roiTess = await tryTesseractOnCrop(canvas, ROI_CROP, onProgress)
    hasInk = hasInk || roiTess.hasInk
    text = roiTess.text
    confidence = roiTess.confidence

    if (!text) {
      onProgress?.({
        status: 'recognizing',
        progress: 85,
        message: 'Geniş açı ile son tarama yapılıyor...'
      })
      const fullTess = await tryTesseractOnCrop(canvas, FULL_CROP)
      hasInk = hasInk || fullTess.hasInk
      if (fullTess.text) {
        text = fullTess.text
        confidence = fullTess.confidence
      }
    }
  }

  const ocrResult: OcrResult | null = text
    ? {
        text,
        confidence,
        lowConfidence: confidence < 50,
        words: text.split(/\s+/).map((w) => ({ text: w, confidence }))
      }
    : null

  return {
    text,
    confidence,
    engineName,
    hasInk,
    ocrResult
  }
}
