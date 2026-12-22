/**
 * ============================================================================
 * Bengü Taş — Yedek Tesseract.js Çevrimdışı WASM Adaptörü (Infrastructure)
 * ----------------------------------------------------------------------------
 * Görevi: İsteğe bağlı matbu/baskı metin karşılaştırması için tarayıcı içi
 * çevrimdışı Tesseract Türkçe dil motorunu sağlayan yardımcı adaptördür.
 * ============================================================================
 */

import { createWorker, Worker, PSM } from 'tesseract.js'
import { cleanOcrText } from '../../domain/ocr/ctc'
import { OcrProgressUpdate, OcrResult } from '../../domain/ocr/types'
import { getAppRootUrl } from '../utils/url'

export { PSM }

let cachedWorker: Worker | null = null
let isInitializing = false

export async function getOcrWorker(
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<Worker> {
  if (cachedWorker) return cachedWorker

  if (isInitializing) {
    while (isInitializing) {
      await new Promise((r) => setTimeout(r, 100))
    }
    if (cachedWorker) return cachedWorker
  }

  isInitializing = true
  try {
    onProgress?.({
      status: 'loading',
      progress: 10,
      message: 'Okuma motoru ve Türkçe dil paketi hazırlanıyor...'
    })

    const rootUrl = getAppRootUrl()
    const worker = await createWorker('tur', 1, {
      workerPath: `${rootUrl}tesseract/worker.min.js`,
      corePath: `${rootUrl}tesseract`,
      langPath: `${rootUrl}tesseract`,
      logger: (m) => {
        if (m.status === 'recognizing text') {
          const pct = Math.min(100, Math.round((m.progress || 0) * 100))
          onProgress?.({
            status: 'recognizing',
            progress: 30 + Math.floor(pct * 0.7),
            message: `Yazı taranıyor: %${pct}`
          })
        } else if (m.status === 'loading tesseract core') {
          onProgress?.({
            status: 'loading_core',
            progress: 25,
            message: 'WebAssembly çekirdeği yükleniyor...'
          })
        } else if (m.status === 'loading language traineddata') {
          onProgress?.({
            status: 'loading_lang',
            progress: 40,
            message: 'Türkçe dil verisi yükleniyor...'
          })
        }
      }
    })

    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      tessedit_char_whitelist: 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZabcçdefgğhıijklmnoöprsştuüvyz0123456789 ',
      preserve_interword_spaces: '1'
    })

    cachedWorker = worker
    return worker
  } finally {
    isInitializing = false
  }
}

export async function performOcr(
  imageSource: string | HTMLCanvasElement,
  onProgress?: (update: OcrProgressUpdate) => void,
  psmMode?: PSM
): Promise<OcrResult> {
  const worker = await getOcrWorker(onProgress)

  if (psmMode) {
    await worker.setParameters({ tessedit_pageseg_mode: psmMode })
  }

  onProgress?.({
    status: 'recognizing',
    progress: 50,
    message: 'Yazı taranıyor ve harfler çözülüyor...'
  })

  const { data } = await worker.recognize(imageSource)
  const cleaned = cleanOcrText(data.text)
  let confidence = Math.round(data.confidence || 0)

  const words = (data.words || [])
    .map((w) => ({
      text: cleanOcrText(w.text),
      confidence: Math.round(w.confidence || 0)
    }))
    .filter((w) => w.text.length > 0)

  const isHallucination =
    (cleaned.length > 100 && words.length > 15 && confidence < 65) ||
    (words.length >= 6 && words.filter((w) => w.text.length === 1).length > words.length * 0.6)

  const finalText = isHallucination ? '' : cleaned
  if (isHallucination) {
    confidence = Math.min(confidence, 25)
  }

  onProgress?.({
    status: 'done',
    progress: 100,
    message: isHallucination ? 'Gürültü filtrelendi.' : 'Okuma tamamlandı.'
  })

  return {
    text: finalText,
    confidence,
    lowConfidence: confidence < 65,
    words: isHallucination ? [] : words
  }
}

export async function terminateOcrWorker(): Promise<void> {
  if (cachedWorker) {
    try {
      await cachedWorker.terminate()
    } catch (e) {
      console.warn('Worker termination warning:', e)
    }
    cachedWorker = null
  }
}
