/**
 * ============================================================================
 * Bengü Taş — El Yazısı Tanıma Kullanım Senaryosu (Application Layer)
 * ----------------------------------------------------------------------------
 * Görevi: Kamera veya galeriden gelen görüntüyü aktif sıfırdan eğitilmiş
 * BengüCRNN ONNX motoruna yönlendirir; halüsinasyon kilidi (isPlausibleOcrText)
 * ile boş/gürültülü yüzeylerden uydurma metin dönmesini engeller.
 * ============================================================================
 */

import { HandwritingRecognitionOutput, OcrEngineType, OcrProgressUpdate, OcrResult } from '../../domain/ocr/types'
import { isPlausibleOcrText } from '../../domain/ocr/ctc'
import { CropRect, prepareCrnnInputs, preprocessImage } from '../../infrastructure/ocr/preprocess'
import { runBenguNetOcr } from '../../infrastructure/ocr/bengu-crnn-onnx.adapter'
import { PSM, performOcr } from '../../infrastructure/ocr/tesseract-wasm.adapter'

const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 }

export interface RecognizeHandwritingOptions {
  /** Kamera rehber kutusu zaten piksel hassasiyetiyle kırpıldıysa true. */
  isPreCropped?: boolean
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

async function tryTesseract(
  canvas: HTMLCanvasElement,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<{ text: string; confidence: number; hasInk: boolean }> {
  await yieldToMain()

  const { processedCanvas, hasInk } = await preprocessImage(canvas, {
    crop: FULL_CROP,
    maxDimension: 1400,
    applyThreshold: true,
    autoCropInk: true,
    skipDataUrl: true
  })

  if (!hasInk) return { text: '', confidence: 0, hasInk: false }

  const pass1 = await performOcr(processedCanvas, onProgress, PSM.SINGLE_LINE)
  let text = pass1.text?.trim() || ''
  let confidence = pass1.confidence

  if (!text || confidence < 55) {
    const pass2 = await performOcr(processedCanvas, undefined, PSM.SINGLE_BLOCK)
    if (pass2.text?.trim() && pass2.confidence > confidence) {
      text = pass2.text.trim()
      confidence = pass2.confidence
    }
  }

  if (!isPlausibleOcrText(text, confidence)) {
    return { text: '', confidence: 0, hasInk: true }
  }

  return { text, confidence, hasInk: true }
}

export async function recognizeHandwriting(
  canvas: HTMLCanvasElement,
  engineType: OcrEngineType,
  onProgress?: (update: OcrProgressUpdate) => void,
  options: RecognizeHandwritingOptions = {}
): Promise<HandwritingRecognitionOutput> {
  let text = ''
  let confidence = 0
  let hasInk = false
  let engineName = 'BengüCRNN AI (Sıfırdan Eğitim — My Model)'
  let crnnRuntimeFailed = false

  if (engineType === 'bengunet') {
    onProgress?.({
      status: 'recognizing',
      progress: 22,
      message: options.isPreCropped
        ? 'Sarı çerçeve içindeki el yazısı temizleniyor...'
        : 'Fotoğraftaki el yazısı ayrıştırılıyor...'
    })
    await yieldToMain()

    try {
      const prepared = prepareCrnnInputs(canvas, {
        crop: FULL_CROP,
        maxDimension: 960
      })
      hasInk = prepared.hasInk

      if (prepared.hasInk) {
        const pred = await runBenguNetOcr(prepared, onProgress, Boolean(options.isPreCropped))
        text = pred.text
        confidence = pred.confidence
      }
    } catch (err) {
      crnnRuntimeFailed = true
      console.warn('BengüCRNN çalışma hatası, Tesseract yedeğine geçiliyor:', err)
      onProgress?.({
        status: 'recognizing',
        progress: 52,
        message: 'BengüCRNN yanıt veremedi, Tesseract Türkçe yedeğine geçiliyor...'
      })
    }
  }

  // Yalnızca kullanıcı Tesseract seçtiyse VEYA BengüCRNN teknik hata verdiyse Tesseract çalıştır.
  // Boş kâğıtta veya okunamayan gürültüde Tesseract'a düşüp halüsinasyon üretmeyi engeller.
  if (engineType === 'tesseract' || crnnRuntimeFailed) {
    engineName = 'Tesseract v5.1 (Türkçe Sözlük)'
    onProgress?.({
      status: 'recognizing',
      progress: 55,
      message: 'Tesseract Türkçe sözlük ile tarıyor...'
    })

    const res = await tryTesseract(canvas, onProgress)
    text = res.text
    confidence = res.confidence
    hasInk = hasInk || res.hasInk
  }

  const ocrResult: OcrResult | null = text
    ? {
        text,
        confidence,
        lowConfidence: confidence < 55,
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
