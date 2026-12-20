/**
 * Bengü Taş — El Yazısı Tanıma Kullanım Senaryosu (Application Layer)
 */

import { HandwritingRecognitionOutput, OcrEngineType, OcrProgressUpdate, OcrResult } from '../../domain/ocr/types'
import { CropRect, preprocessImage } from '../../infrastructure/ocr/preprocess'
import { runBenguNetOcr } from '../../infrastructure/ocr/bengu-crnn-onnx.adapter'
import { PSM, performOcr } from '../../infrastructure/ocr/tesseract-wasm.adapter'

const ROI_CROP: CropRect = { x: 0.04, y: 0.12, width: 0.92, height: 0.76 }
const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 }

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

async function tryCrnnOnCrop(
  canvas: HTMLCanvasElement,
  crop: CropRect,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  await yieldToMain()

  const [{ processedCanvas: binaryCanvas, hasInk }, { processedCanvas: grayCanvas }] = await Promise.all([
    preprocessImage(canvas, {
      crop,
      maxDimension: 1024,
      applyThreshold: true,
      adaptive: true,
      autoCropInk: false,
      skipDataUrl: true
    }),
    preprocessImage(canvas, {
      crop,
      maxDimension: 1024,
      applyThreshold: false,
      autoCropInk: false,
      normalizeLighting: true,
      skipDataUrl: true
    })
  ])

  if (!hasInk) return { text: '', confidence: 0, hasInk: false }

  const pred = await runBenguNetOcr(binaryCanvas, grayCanvas, onProgress)
  return {
    text: pred.text?.trim() || '',
    confidence: pred.confidence,
    hasInk: true
  }
}

async function tryTesseractOnCrop(
  canvas: HTMLCanvasElement,
  crop: CropRect,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  await yieldToMain()

  const { processedCanvas, hasInk } = await preprocessImage(canvas, {
    crop,
    maxDimension: 1400,
    applyThreshold: true,
    adaptive: true,
    autoCropInk: true,
    skipDataUrl: true
  })

  if (!hasInk) return { text: '', confidence: 0, hasInk: false }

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
 * Ortak ROI + Tam Kare yedekli motor çalıştırıcı (DRY).
 */
async function runWithFullFrameFallback(
  runner: (crop: CropRect) => Promise<{ text: string; confidence: number; hasInk: boolean }>,
  onFallback?: () => void
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  const roiRes = await runner(ROI_CROP)
  if (roiRes.text) return roiRes

  onFallback?.()
  const fullRes = await runner(FULL_CROP)
  return {
    text: fullRes.text,
    confidence: fullRes.confidence,
    hasInk: roiRes.hasInk || fullRes.hasInk
  }
}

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
      progress: 24,
      message: 'Görüntü ön işleniyor ve BengüCRNN hazırlanıyor...'
    })
    try {
      const res = await runWithFullFrameFallback(
        (c) => tryCrnnOnCrop(canvas, c, onProgress),
        () =>
          onProgress?.({
            status: 'recognizing',
            progress: 72,
            message: 'BengüCRNN tam kare tarama deniyor...'
          })
      )
      text = res.text
      confidence = res.confidence
      hasInk = res.hasInk
    } catch (err) {
      console.warn('BengüCRNN hatası, Tesseract yedeğine geçiliyor:', err)
      onProgress?.({
        status: 'recognizing',
        progress: 52,
        message: 'BengüCRNN yanıt veremedi, Tesseract Türkçe yedeğine geçiliyor...'
      })
    }
  }

  if (!text || engineType === 'tesseract') {
    engineName = 'Tesseract v5.1 (Türkçe Sözlük)'
    onProgress?.({
      status: 'recognizing',
      progress: 55,
      message: 'Tesseract el yazısı tarıyor...'
    })

    const res = await runWithFullFrameFallback(
      (c) => tryTesseractOnCrop(canvas, c, onProgress),
      () =>
        onProgress?.({
          status: 'recognizing',
          progress: 85,
          message: 'Geniş açı ile son tarama yapılıyor...'
        })
    )
    text = res.text
    confidence = res.confidence
    hasInk = hasInk || res.hasInk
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
