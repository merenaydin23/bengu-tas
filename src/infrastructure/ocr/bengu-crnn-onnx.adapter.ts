/**
 * Bengü Taş — BengüCRNN ONNX Runtime Web Adaptörü (Infrastructure Layer)
 * Canvas satır segmentasyonu, defter çizgisi filtreleme, eğim düzeltme ve ONNX çıkarımını yürütür;
 * saf CTC kod çözme ve metin temizleme Domain katmanından (domain/ocr/ctc.ts) alınır.
 */

import * as ort from 'onnxruntime-web'
import { cleanOcrText, decodeCtcBeam } from '../../domain/ocr/ctc'
import { BenguNetPrediction } from '../../domain/ocr/types'
import { getAppRootUrl } from '../utils/url'

const DEFAULT_TURKISH_VOCAB: string[] = [
  '[blank]',
  ..." 0123456789ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZQWXabcçdefgğhıijklmnoöprsştuüvyzqwx.,'-:!?"
]

const IMG_H = 64
const MIN_W = 64
const MAX_W = 448

let cachedSession: ort.InferenceSession | null = null
let cachedVocab: string[] | null = null

export async function getBenguNetSession(): Promise<{
  session: ort.InferenceSession
  vocab: string[]
}> {
  const rootUrl = getAppRootUrl()

  if (!cachedVocab) {
    try {
      const resp = await fetch(`${rootUrl}model/vocab.json`)
      if (resp.ok) {
        const parsed = await resp.json()
        if (Array.isArray(parsed) && parsed.length > 10) {
          cachedVocab = parsed
        }
      }
    } catch {
      // Yerel yedek sözlük
    }
    if (!cachedVocab) {
      cachedVocab = DEFAULT_TURKISH_VOCAB
    }
  }

  if (!cachedSession) {
    const modelUrl = `${rootUrl}model/bengu_crnn.onnx`
    ort.env.wasm.wasmPaths = `${rootUrl}ort/`
    ort.env.wasm.numThreads = 1

    cachedSession = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ['wasm']
    })
  }

  return { session: cachedSession, vocab: cachedVocab }
}

interface LineRect {
  x: number
  y: number
  w: number
  h: number
}

function detectTextLines(binaryCanvas: HTMLCanvasElement): LineRect[] {
  const ctx = binaryCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []

  const width = binaryCanvas.width
  const height = binaryCanvas.height
  const data = ctx.getImageData(0, 0, width, height).data

  const rowInk = new Int32Array(height)
  const fullLineLimit = Math.floor(width * 0.72)

  for (let y = 0; y < height; y++) {
    let count = 0
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      if (data[(rowOff + x) * 4] < 128) count++
    }
    rowInk[y] = count > fullLineLimit ? 0 : count
  }

  const rawBands: { y1: number; y2: number }[] = []
  let inBand = false
  let startY = 0
  for (let y = 0; y < height; y++) {
    if (rowInk[y] >= 3) {
      if (!inBand) {
        inBand = true
        startY = y
      }
    } else if (inBand) {
      inBand = false
      rawBands.push({ y1: startY, y2: y })
    }
  }
  if (inBand) rawBands.push({ y1: startY, y2: height })
  if (rawBands.length === 0) return []

  const mergeGap = Math.max(7, Math.floor(height * 0.022))
  const merged: { y1: number; y2: number }[] = [rawBands[0]]
  for (let i = 1; i < rawBands.length; i++) {
    const prev = merged[merged.length - 1]
    const curr = rawBands[i]
    if (curr.y1 - prev.y2 <= mergeGap) {
      prev.y2 = curr.y2
    } else {
      merged.push(curr)
    }
  }

  const lines: LineRect[] = []
  for (const band of merged) {
    if (band.y2 - band.y1 < 8) continue

    let minX = width
    let maxX = 0
    let inkTotal = 0
    for (let y = band.y1; y < band.y2; y++) {
      if (rowInk[y] === 0) continue
      const rowOff = y * width
      for (let x = 0; x < width; x++) {
        if (data[(rowOff + x) * 4] < 128) {
          inkTotal++
          if (x < minX) minX = x
          if (x > maxX) maxX = x
        }
      }
    }

    if (inkTotal < 20 || maxX <= minX) continue

    const padX = Math.max(12, Math.round((band.y2 - band.y1) * 0.28))
    const padY = Math.max(7, Math.round((band.y2 - band.y1) * 0.18))
    const rx = Math.max(0, minX - padX)
    const ry = Math.max(0, band.y1 - padY)
    const rw = Math.min(width - rx, maxX - minX + 1 + padX * 2)
    const rh = Math.min(height - ry, band.y2 - band.y1 + padY * 2)

    if (rw >= 12 && rh >= 10) {
      lines.push({ x: rx, y: ry, w: rw, h: rh })
    }
  }

  return lines
}

function estimateLineSkewAngle(binaryCanvas: HTMLCanvasElement, rect: LineRect): number {
  if (rect.w < rect.h * 1.8) return 0

  const sampleW = Math.min(120, rect.w)
  const sampleH = Math.max(16, Math.round(rect.h * (sampleW / rect.w)))
  const probe = document.createElement('canvas')
  probe.width = sampleW
  probe.height = sampleH
  const pCtx = probe.getContext('2d', { willReadFrequently: true })
  if (!pCtx) return 0

  pCtx.fillStyle = '#FFFFFF'
  pCtx.fillRect(0, 0, sampleW, sampleH)
  pCtx.drawImage(binaryCanvas, rect.x, rect.y, rect.w, rect.h, 0, 0, sampleW, sampleH)
  const px = pCtx.getImageData(0, 0, sampleW, sampleH).data

  const angles = [-7, -5, -3.5, -2, 0, 2, 3.5, 5, 7]
  let bestAngle = 0
  let zeroVar = 0
  let bestVar = -1
  const cx = sampleW / 2
  const cy = sampleH / 2

  for (const deg of angles) {
    const rad = (deg * Math.PI) / 180
    const sinA = Math.sin(rad)
    const cosA = Math.cos(rad)
    const rowProj = new Float32Array(sampleH)

    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        if (px[(y * sampleW + x) * 4] < 128) {
          const ry = Math.round(-(x - cx) * sinA + (y - cy) * cosA + cy)
          if (ry >= 0 && ry < sampleH) rowProj[ry] += 1
        }
      }
    }

    let sum = 0
    for (let y = 0; y < sampleH; y++) sum += rowProj[y]
    const mean = sum / sampleH
    let variance = 0
    for (let y = 0; y < sampleH; y++) {
      const d = rowProj[y] - mean
      variance += d * d
    }

    if (deg === 0) zeroVar = variance
    if (variance > bestVar) {
      bestVar = variance
      bestAngle = deg
    }
  }

  return bestVar > zeroVar * 1.08 ? bestAngle : 0
}

function prepareCrnnTensor(
  sourceCanvas: HTMLCanvasElement,
  binaryCanvas: HTMLCanvasElement,
  rect: LineRect
): { data: Float32Array; width: number } | null {
  const skewDeg = estimateLineSkewAngle(binaryCanvas, rect)

  const ratio = rect.w / Math.max(1, rect.h)
  const scaledW = Math.max(32, Math.min(MAX_W, Math.ceil(IMG_H * ratio)))
  const paddedW = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(scaledW / 16) * 16))

  const tempCanvas = document.createElement('canvas')
  tempCanvas.width = scaledW
  tempCanvas.height = IMG_H
  const ctx = tempCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, scaledW, IMG_H)

  if (skewDeg !== 0) {
    ctx.save()
    ctx.translate(scaledW / 2, IMG_H / 2)
    ctx.rotate((-skewDeg * Math.PI) / 180)
    ctx.drawImage(sourceCanvas, rect.x, rect.y, rect.w, rect.h, -scaledW / 2, -IMG_H / 2, scaledW, IMG_H)
    ctx.restore()
  } else {
    ctx.drawImage(sourceCanvas, rect.x, rect.y, rect.w, rect.h, 0, 0, scaledW, IMG_H)
  }

  const pixels = ctx.getImageData(0, 0, scaledW, IMG_H).data
  const tensorData = new Float32Array(IMG_H * paddedW)

  for (let y = 0; y < IMG_H; y++) {
    let lastNorm = 1.0
    for (let x = 0; x < scaledW; x++) {
      const idx = (y * scaledW + x) * 4
      const gray = 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2]
      lastNorm = (gray / 255.0 - 0.5) / 0.5
      tensorData[y * paddedW + x] = lastNorm
    }
    for (let x = scaledW; x < paddedW; x++) {
      tensorData[y * paddedW + x] = lastNorm
    }
  }

  return { data: tensorData, width: paddedW }
}

export async function runBenguNetOcr(
  binaryCanvas: HTMLCanvasElement,
  grayCanvas?: HTMLCanvasElement
): Promise<BenguNetPrediction> {
  const { session, vocab } = await getBenguNetSession()
  const lines = detectTextLines(binaryCanvas)

  if (lines.length === 0) {
    return { text: '', confidence: 0, charCount: 0, lineCount: 0 }
  }

  const featureSource = grayCanvas || binaryCanvas
  const lineTexts: string[] = []
  let confWeightedSum = 0
  let totalChars = 0

  for (const rect of lines) {
    const prepared = prepareCrnnTensor(featureSource, binaryCanvas, rect)
    if (!prepared) continue

    const tensor = new ort.Tensor('float32', prepared.data, [1, 1, IMG_H, prepared.width])
    const results = await session.run({ input: tensor })
    const outTensor = results.output
    const dims = outTensor.dims
    const decoded = decodeCtcBeam(
      outTensor.data as Float32Array,
      Number(dims[1]),
      Number(dims[2]),
      vocab,
      6
    )

    if (decoded.text) {
      lineTexts.push(decoded.text)
      confWeightedSum += decoded.confidence * Math.max(1, decoded.charCount)
      totalChars += decoded.charCount
    }
  }

  const combined = cleanOcrText(lineTexts.join(' '))
  const avgConfidence = totalChars > 0 ? Math.round(confWeightedSum / totalChars) : 0

  return {
    text: combined,
    confidence: avgConfidence,
    charCount: combined.length,
    lineCount: lineTexts.length
  }
}
