/**
 * ============================================================================
 * Bengü Taş — BengüCRNN ONNX Runtime WebAssembly Adaptörü (Infrastructure)
 * ----------------------------------------------------------------------------
 * Görevi: Sıfırdan eğitilmiş 14,42 MB bengu_crnn.onnx modelini tamamen tarayıcı
 * içinde (onnxruntime-web/wasm) çalıştırır. 8-bağlantılı bileşen analizi ile
 * masa/çizgi reddi, Türkçe nokta koruma, −12°..+12° eğim düzeltme, uzun satır
 * bölme ve silik kalem için çift geçişli gamma (γ=1,55) çıkarımı uygular.
 * ============================================================================
 */

import * as ort from 'onnxruntime-web/wasm'
import { cleanOcrText, decodeCtcBeam, isPlausibleOcrText } from '../../domain/ocr/ctc'
import { BenguNetPrediction, OcrProgressUpdate } from '../../domain/ocr/types'
import { CrnnPreparedPair } from './preprocess'
import { getAppRootUrl } from '../utils/url'

const DEFAULT_TURKISH_VOCAB: string[] = [
  '[blank]',
  ..." 0123456789ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZQWXabcçdefgğhıijklmnoöprsştuüvyzqwx.,'-:!?"
]

const IMG_H = 64
const MIN_W = 64
const MAX_W = 448
const MAX_LINES_PER_SCAN = 5
const SESSION_INIT_TIMEOUT_MS = 45000
const INFERENCE_TIMEOUT_MS = 15000

let cachedSession: ort.InferenceSession | null = null
let cachedVocab: string[] | null = null
let sessionInitPromise: Promise<{ session: ort.InferenceSession; vocab: string[] }> | null = null

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(
      () => reject(new Error(`${label} zaman aşımına uğradı (${Math.round(ms / 1000)} sn).`)),
      ms
    )
  })
  try {
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timerId !== undefined) clearTimeout(timerId)
  }
}

async function fetchModelBytesWithProgress(
  modelUrl: string,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<Uint8Array> {
  const response = await fetch(modelUrl)
  if (!response.ok) {
    throw new Error(`Model indirilemedi (HTTP ${response.status}).`)
  }

  const totalBytes = Number(response.headers.get('content-length') || 0)
  const reader = response.body?.getReader()

  if (!reader) {
    const buf = await response.arrayBuffer()
    return new Uint8Array(buf)
  }

  const chunks: Uint8Array[] = []
  let loadedBytes = 0
  let lastReportedPct = -1

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loadedBytes += value.byteLength

      if (totalBytes > 0) {
        const dlPct = Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
        if (dlPct >= lastReportedPct + 8 || dlPct === 100) {
          lastReportedPct = dlPct
          const mbDone = (loadedBytes / (1024 * 1024)).toFixed(1)
          const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1)
          onProgress?.({
            status: 'loading_model',
            progress: 28 + Math.round(dlPct * 0.2), // 28 -> 48
            message: `BengüCRNN modeli indiriliyor (${mbDone}/${mbTotal} MB)...`
          })
        }
      }
    }
  }

  const merged = new Uint8Array(loadedBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

export async function getBenguNetSession(
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<{
  session: ort.InferenceSession
  vocab: string[]
}> {
  if (cachedSession && cachedVocab) {
    return { session: cachedSession, vocab: cachedVocab }
  }

  if (sessionInitPromise) {
    return sessionInitPromise
  }

  const rootUrl = getAppRootUrl()

  sessionInitPromise = (async () => {
    try {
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

      onProgress?.({
        status: 'loading_model',
        progress: 28,
        message: 'BengüCRNN yapay zekâ modeli hazırlanıyor...'
      })
      await yieldToMain()

      const modelUrl = `${rootUrl}model/bengu_crnn.onnx`
      const modelBytes = await withTimeout(
        fetchModelBytesWithProgress(modelUrl, onProgress),
        SESSION_INIT_TIMEOUT_MS,
        'Model indirme'
      )

      onProgress?.({
        status: 'initializing_wasm',
        progress: 50,
        message: 'WebAssembly çıkarım motoru başlatılıyor...'
      })
      await yieldToMain()

      ort.env.wasm.wasmPaths = `${rootUrl}ort/`
      ort.env.wasm.numThreads = 1
      ort.env.wasm.proxy = false

      cachedSession = await withTimeout(
        ort.InferenceSession.create(modelBytes, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'basic'
        }),
        SESSION_INIT_TIMEOUT_MS,
        'ONNX motor kurulumu'
      )

      return { session: cachedSession, vocab: cachedVocab }
    } catch (err) {
      sessionInitPromise = null
      throw err
    }
  })()

  return sessionInitPromise
}

interface InkComponent {
  x: number
  y: number
  w: number
  h: number
  area: number
  touchesBorder: boolean
}

interface LineRect {
  x: number
  y: number
  w: number
  h: number
  inkTotal: number
}

/**
 * 8-bağlantılı bileşen çıkarıcı (sıfır çöp bellek tahsisi ile yüksek hızlı BFS).
 */
function extractInkComponents(binaryData: Uint8Array, width: number, height: number): InkComponent[] {
  const total = width * height
  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  const components: InkComponent[] = []

  for (let y = 0; y < height; y++) {
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const startIdx = rowOff + x
      if (visited[startIdx] || binaryData[startIdx] !== 0) continue

      let head = 0
      let tail = 0
      queue[tail++] = startIdx
      visited[startIdx] = 1

      let minX = x
      let maxX = x
      let minY = y
      let maxY = y
      let area = 0

      while (head < tail) {
        const idx = queue[head++]
        const cy = Math.floor(idx / width)
        const cx = idx - cy * width
        area++
        if (cx < minX) minX = cx
        if (cx > maxX) maxX = cx
        if (cy < minY) minY = cy
        if (cy > maxY) maxY = cy

        const yStart = cy > 0 ? cy - 1 : 0
        const yEnd = cy < height - 1 ? cy + 1 : height - 1
        const xStart = cx > 0 ? cx - 1 : 0
        const xEnd = cx < width - 1 ? cx + 1 : width - 1

        for (let ny = yStart; ny <= yEnd; ny++) {
          const nRow = ny * width
          for (let nx = xStart; nx <= xEnd; nx++) {
            const nIdx = nRow + nx
            if (!visited[nIdx] && binaryData[nIdx] === 0) {
              visited[nIdx] = 1
              queue[tail++] = nIdx
            }
          }
        }
      }

      components.push({
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
        area,
        touchesBorder: minX <= 2 || maxX >= width - 3 || minY <= 2 || maxY >= height - 3
      })
    }
  }

  return components
}

/**
 * Masa kenarı, parmak gölgesi, defter çizgisi ve izole lekeleri reddederek
 * yalnızca gerçek el yazısı satırlarını (Türkçe noktalama işaretleriyle birlikte) çıkarır.
 */
function detectTextLinesFromComponents(
  binaryData: Uint8Array,
  width: number,
  height: number,
  isPreCropped: boolean = false
): LineRect[] {
  const comps = extractInkComponents(binaryData, width, height)
  if (comps.length === 0) return []

  const imgArea = width * height
  const charComps: InkComponent[] = []
  const dotComps: InkComponent[] = []

  for (const c of comps) {
    const aspect = c.w / Math.max(1, c.h)
    const fillRatio = c.area / Math.max(1, c.w * c.h)

    // Tekil sensör tozunu ele
    if (c.area < 4) continue
    // Yalnızca katı dolu dev karanlık alanları (masa/el) ele; büyük bitişik el yazısını (düşük fillRatio) koru!
    if (c.area > imgArea * 0.28) continue
    if (c.area > imgArea * 0.12 && fillRatio > 0.58) continue

    // Kenara değen bileşenler: yalnızca katı koyu masa/parmak/kenar şeridini ele;
    // sarı kutunun kenarına hafif değen büyük veya bitişik el yazısını SİLME!
    if (c.touchesBorder) {
      if (fillRatio > 0.52 && (c.area > imgArea * 0.015 || c.w > width * 0.45 || c.h > height * 0.45)) {
        continue
      }
      if (aspect > 10.0 || aspect < 0.1) {
        continue
      }
      if (!isPreCropped && (c.area > imgArea * 0.02 || c.w > width * 0.45 || c.h > height * 0.45)) {
        continue
      }
      if (fillRatio > 0.55 && (c.x <= 2 || c.x + c.w >= width - 3)) {
        continue
      }
    }

    // Uzun ince defter çizgilerini / kareli ızgara parçalarını ele
    if ((aspect > 14.0 && c.h <= 8) || (aspect < 0.07 && c.w <= 8)) continue

    // Kenarlara yakın katı dolu koyu leke/parmak ucu kütlelerini ele
    if (fillRatio > 0.72 && c.w > 18 && c.h > 18 && (c.x < width * 0.1 || c.x + c.w > width * 0.9)) {
      continue
    }

    if (c.h >= 9 && c.area >= 14) {
      charComps.push(c)
    } else if (c.area >= 4 && c.w <= 28 && c.h <= 24) {
      dotComps.push(c)
    }
  }

  if (charComps.length === 0) return []

  // Medyan harf yüksekliğine göre aşırı küçük dağınık gürültüyü ele
  const sortedHeights = charComps.map((c) => c.h).sort((a, b) => a - b)
  const medH = sortedHeights[Math.floor(sortedHeights.length / 2)]
  const filteredChars = charComps.filter((c) => c.h >= Math.max(8, medH * 0.22))
  if (filteredChars.length === 0) return []

  // Karakterleri yatay metin satırlarına kümele
  filteredChars.sort((a, b) => a.y + a.h * 0.5 - (b.y + b.h * 0.5))
  const clusters: InkComponent[][] = []

  for (const c of filteredChars) {
    const cy = c.y + c.h * 0.5
    let placed = false

    for (const cluster of clusters) {
      let clY1 = height
      let clY2 = 0
      for (const item of cluster) {
        if (item.y < clY1) clY1 = item.y
        if (item.y + item.h > clY2) clY2 = item.y + item.h
      }
      const clH = Math.max(12, clY2 - clY1)
      const overlap = Math.min(c.y + c.h, clY2) - Math.max(c.y, clY1)
      if (overlap >= -clH * 0.15 && Math.abs(cy - (clY1 + clY2) * 0.5) <= Math.max(clH, c.h) * 0.72) {
        cluster.push(c)
        placed = true
        break
      }
    }

    if (!placed) {
      clusters.push([c])
    }
  }

  // Türkçe noktalama ve üst/alt işaretleri (İ, Ö, Ü, Ç, Ş, Ğ) en yakın harf satırına bağla
  for (const d of dotComps) {
    const dx = d.x + d.w * 0.5
    const dy = d.y + d.h * 0.5
    let bestCluster: InkComponent[] | null = null
    let bestDist = Infinity

    for (const cluster of clusters) {
      for (const c of cluster) {
        if (d.x + d.w >= c.x - c.h * 0.35 && d.x <= c.x + c.w + c.h * 0.35) {
          let vDist = 0
          if (dy < c.y) {
            vDist = c.y - (d.y + d.h)
          } else if (dy > c.y + c.h) {
            vDist = d.y - (c.y + c.h)
          }
          if (vDist >= -4 && vDist <= Math.max(14, c.h * 0.55)) {
            const dist = Math.abs(dx - (c.x + c.w * 0.5)) + vDist
            if (dist < bestDist) {
              bestDist = dist
              bestCluster = cluster
            }
          }
        }
      }
    }

    if (bestCluster) {
      bestCluster.push(d)
    }
  }

  // Her satır içindeki uzak kenar lekesi aykırı değerlerini temizle
  const cleanLines: LineRect[] = []
  for (let cluster of clusters) {
    if (cluster.length === 0) continue
    cluster.sort((a, b) => a.x - b.x)

    const charHeights = cluster.filter((c) => c.h >= 9).map((c) => c.h).sort((a, b) => a - b)
    const clH = charHeights.length > 0 ? Math.max(12, charHeights[Math.floor(charHeights.length / 2)]) : 12

    if (cluster.length >= 3) {
      const groups: InkComponent[][] = [[cluster[0]]]
      for (let i = 1; i < cluster.length; i++) {
        const c = cluster[i]
        const prevGroup = groups[groups.length - 1]
        let prevMaxX = 0
        for (const p of prevGroup) {
          if (p.x + p.w > prevMaxX) prevMaxX = p.x + p.w
        }
        if (c.x - prevMaxX <= Math.max(45, clH * 2.8)) {
          prevGroup.push(c)
        } else {
          groups.push([c])
        }
      }

      const maxGroupChars = Math.max(...groups.map((g) => g.length))
      const kept: InkComponent[] = []
      for (const g of groups) {
        if (g.length === 1 && maxGroupChars >= 2) {
          const b = g[0]
          const fill = b.area / Math.max(1, b.w * b.h)
          if (fill > 0.52 || b.x < width * 0.12 || b.x + b.w > width * 0.88) {
            continue
          }
        }
        kept.push(...g)
      }
      cluster = kept
    }

    if (cluster.length === 0) continue

    let x1 = width
    let y1 = height
    let x2 = 0
    let y2 = 0
    let totalInk = 0
    for (const c of cluster) {
      if (c.x < x1) x1 = c.x
      if (c.y < y1) y1 = c.y
      if (c.x + c.w > x2) x2 = c.x + c.w
      if (c.y + c.h > y2) y2 = c.y + c.h
      totalInk += c.area
    }

    const lw = x2 - x1
    const lh = y2 - y1
    const boxFill = totalInk / Math.max(1, lw * lh)

    // İnce düz çizgi veya tamamen dolu siyah çubuksa ele
    if (lw < 12 || lh < 10 || totalInk < 35) continue
    if (boxFill > 0.72) continue
    if (lw / Math.max(1, lh) > 18 && lh < 14) continue

    cleanLines.push({ x: x1, y: y1, w: lw, h: lh, inkTotal: totalInk })
  }

  if (cleanLines.length === 0) return []

  if (cleanLines.length > MAX_LINES_PER_SCAN) {
    return cleanLines
      .slice()
      .sort((a, b) => b.inkTotal - a.inkTotal)
      .slice(0, MAX_LINES_PER_SCAN)
      .sort((a, b) => a.y - b.y)
  }

  return cleanLines.sort((a, b) => a.y - b.y)
}

function estimateLineSkewAngle(
  binaryData: Uint8Array,
  fullW: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): number {
  if (rw < rh * 1.6) return 0

  const sampleW = Math.min(140, rw)
  const sampleH = Math.max(20, Math.round(rh * (sampleW / rw)))
  const inkPtsX: number[] = []
  const inkPtsY: number[] = []

  const stepX = rw / sampleW
  const stepY = rh / sampleH
  for (let sy = 0; sy < sampleH; sy++) {
    const srcY = Math.min(ry + rh - 1, ry + Math.floor(sy * stepY))
    const rowOff = srcY * fullW
    for (let sx = 0; sx < sampleW; sx++) {
      const srcX = Math.min(rx + rw - 1, rx + Math.floor(sx * stepX))
      if (binaryData[rowOff + srcX] === 0) {
        inkPtsX.push(sx)
        inkPtsY.push(sy)
      }
    }
  }

  if (inkPtsX.length < 15) return 0

  const angles = [-12, -9, -6, -4, -2, 0, 2, 4, 6, 9, 12]
  const cx = sampleW / 2
  const cy = sampleH / 2
  let bestAngle = 0
  let zeroVar = 0
  let bestVar = -1

  for (const deg of angles) {
    const rad = (deg * Math.PI) / 180
    const sinA = Math.sin(rad)
    const cosA = Math.cos(rad)
    const rowProj = new Float32Array(sampleH)

    for (let i = 0; i < inkPtsX.length; i++) {
      const projY = Math.round(-(inkPtsX[i] - cx) * sinA + (inkPtsY[i] - cy) * cosA + cy)
      if (projY >= 0 && projY < sampleH) {
        rowProj[projY] += 1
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

  return bestVar > zeroVar * 1.07 ? bestAngle : 0
}

/**
 * Satır içi yerel kontrast germe (kâğıt -> 255 beyaz, mürekkep -> 10 koyu siyah) ile temiz Canvas üretir.
 */
function buildCleanLineCanvas(
  grayData: Uint8Array,
  fullW: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  skewDeg: number
): HTMLCanvasElement | null {
  const patchLen = rw * rh
  const hist = new Uint32Array(256)
  for (let y = 0; y < rh; y++) {
    const rowOff = (ry + y) * fullW + rx
    for (let x = 0; x < rw; x++) {
      hist[grayData[rowOff + x]]++
    }
  }

  const getPct = (pct: number) => {
    const target = Math.floor((pct / 100) * Math.max(1, patchLen - 1))
    let acc = 0
    for (let v = 0; v < 256; v++) {
      acc += hist[v]
      if (acc > target) return v
    }
    return 255
  }

  const bgVal = getPct(88)
  const inkVal = getPct(2)
  const range = bgVal - inkVal

  // HALÜSİNASYON KİLİDİ: Gerçek koyu mürekkep yoksa (yalnızca hafif kâğıt kırışığı/gölge varsa)
  // kontrast gererek sahte siyah harf üretme — doğrudan reddet!
  if (range < 40 || inkVal > 198) {
    return null
  }

  const patchCanvas = document.createElement('canvas')
  patchCanvas.width = rw
  patchCanvas.height = rh
  const pCtx = patchCanvas.getContext('2d', { willReadFrequently: true })
  if (!pCtx) return null

  const imgData = pCtx.createImageData(rw, rh)
  const out = imgData.data
  for (let y = 0; y < rh; y++) {
    const srcRow = (ry + y) * fullW + rx
    const dstRow = y * rw
    for (let x = 0; x < rw; x++) {
      const raw = grayData[srcRow + x]
      let norm = (raw - inkVal) / range
      if (norm < 0) norm = 0
      else if (norm > 1) norm = 1
      // Zayıf kurşun kalem / mavi tükenmez kalem çizgilerini netleştir, beyaz zemini saf beyaz tut
      const boosted = norm > 0.85 ? 1.0 : Math.pow(norm / 0.85, 1.25) * 0.95
      const val = Math.max(0, Math.min(255, Math.round(boosted * 248 + 7)))
      const o = (dstRow + x) * 4
      out[o] = val
      out[o + 1] = val
      out[o + 2] = val
      out[o + 3] = 255
    }
  }
  pCtx.putImageData(imgData, 0, 0)

  if (skewDeg === 0) {
    return patchCanvas
  }

  // Döndürme sonrası taşmayı önlemek için genişletilmiş tuvalde çevir ve sıkılaştır
  const rad = (-skewDeg * Math.PI) / 180
  const cosA = Math.abs(Math.cos(rad))
  const sinA = Math.abs(Math.sin(rad))
  const rotW = Math.ceil(rw * cosA + rh * sinA)
  const rotH = Math.ceil(rw * sinA + rh * cosA)

  const rotCanvas = document.createElement('canvas')
  rotCanvas.width = rotW
  rotCanvas.height = rotH
  const rCtx = rotCanvas.getContext('2d', { willReadFrequently: true })
  if (!rCtx) return patchCanvas

  rCtx.fillStyle = '#FFFFFF'
  rCtx.fillRect(0, 0, rotW, rotH)
  rCtx.save()
  rCtx.translate(rotW / 2, rotH / 2)
  rCtx.rotate(rad)
  rCtx.drawImage(patchCanvas, -rw / 2, -rh / 2)
  rCtx.restore()

  const rData = rCtx.getImageData(0, 0, rotW, rotH).data
  let minX = rotW
  let minY = rotH
  let maxX = 0
  let maxY = 0
  let count = 0
  for (let y = 0; y < rotH; y++) {
    const rowOff = y * rotW
    for (let x = 0; x < rotW; x++) {
      if (rData[(rowOff + x) * 4] < 200) {
        count++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (count < 20 || maxX <= minX || maxY <= minY) {
    return rotCanvas
  }

  const contentH = maxY - minY + 1
  const px = Math.max(8, Math.round(contentH * 0.18))
  const py = Math.max(6, Math.round(contentH * 0.14))
  const tx1 = Math.max(0, minX - px)
  const ty1 = Math.max(0, minY - py)
  const tx2 = Math.min(rotW, maxX + 1 + px)
  const ty2 = Math.min(rotH, maxY + 1 + py)

  const tight = document.createElement('canvas')
  tight.width = tx2 - tx1
  tight.height = ty2 - ty1
  const tCtx = tight.getContext('2d', { willReadFrequently: true })
  if (!tCtx) return rotCanvas
  tCtx.fillStyle = '#FFFFFF'
  tCtx.fillRect(0, 0, tight.width, tight.height)
  tCtx.drawImage(rotCanvas, tx1, ty1, tight.width, tight.height, 0, 0, tight.width, tight.height)
  return tight
}

/**
 * Çok uzun satırları (>6.8 en/boy) en geniş kelime boşluğundan 2 parçaya böler ki yatayda ezilmesin.
 */
function splitLongLineIfNeeded(lineCanvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const w = lineCanvas.width
  const h = lineCanvas.height
  if (w / Math.max(1, h) <= 6.8 || w < 220) {
    return [lineCanvas]
  }

  const ctx = lineCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return [lineCanvas]

  const data = ctx.getImageData(0, 0, w, h).data
  const xStart = Math.floor(w * 0.3)
  const xEnd = Math.floor(w * 0.7)

  let bestGapCenter = -1
  let bestGapLen = 0
  let curStart = -1

  for (let x = xStart; x <= xEnd; x++) {
    let colInk = 0
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4] < 190) colInk++
    }
    if (colInk <= 1) {
      if (curStart < 0) curStart = x
    } else if (curStart >= 0) {
      const len = x - curStart
      if (len > bestGapLen) {
        bestGapLen = len
        bestGapCenter = Math.floor((curStart + x) / 2)
      }
      curStart = -1
    }
  }
  if (curStart >= 0) {
    const len = xEnd - curStart
    if (len > bestGapLen) {
      bestGapLen = len
      bestGapCenter = Math.floor((curStart + xEnd) / 2)
    }
  }

  if (bestGapCenter < 0 || bestGapLen < Math.max(6, Math.floor(h * 0.14))) {
    return [lineCanvas]
  }

  const pad = Math.max(8, Math.round(h * 0.16))
  const makePart = (sx: number, sw: number) => {
    const part = document.createElement('canvas')
    part.width = sw + pad * 2
    part.height = h
    const pCtx = part.getContext('2d')
    if (pCtx) {
      pCtx.fillStyle = '#FFFFFF'
      pCtx.fillRect(0, 0, part.width, part.height)
      pCtx.drawImage(lineCanvas, sx, 0, sw, h, pad, 0, sw, h)
    }
    return part
  }

  return [makePart(0, bestGapCenter), makePart(bestGapCenter, w - bestGapCenter)]
}

function canvasToCrnnTensor(
  lineCanvas: HTMLCanvasElement,
  gamma: number = 1.0
): { data: Float32Array; width: number } | null {
  const ratio = lineCanvas.width / Math.max(1, lineCanvas.height)
  const scaledW = Math.max(32, Math.min(MAX_W, Math.ceil(IMG_H * ratio)))
  const paddedW = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(scaledW / 16) * 16))

  const tempCanvas = document.createElement('canvas')
  tempCanvas.width = scaledW
  tempCanvas.height = IMG_H
  const ctx = tempCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, scaledW, IMG_H)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(lineCanvas, 0, 0, lineCanvas.width, lineCanvas.height, 0, 0, scaledW, IMG_H)

  const pixels = ctx.getImageData(0, 0, scaledW, IMG_H).data
  // Saf beyaz (+1.0) ile sağ kenar doldurma — karanlık kenar uzaması oluşmaz
  const tensorData = new Float32Array(IMG_H * paddedW)
  tensorData.fill(1.0)

  for (let y = 0; y < IMG_H; y++) {
    const dstRow = y * paddedW
    const srcRow = y * scaledW
    for (let x = 0; x < scaledW; x++) {
      let v01 = pixels[(srcRow + x) * 4] / 255.0
      if (gamma !== 1.0) {
        v01 = Math.pow(v01, gamma)
      }
      tensorData[dstRow + x] = (v01 - 0.5) / 0.5
    }
  }

  return { data: tensorData, width: paddedW }
}

async function runSingleSegmentInference(
  session: ort.InferenceSession,
  vocab: string[],
  segCanvas: HTMLCanvasElement,
  label: string,
  gamma: number = 1.0
): Promise<{ text: string; confidence: number }> {
  const preparedTensor = canvasToCrnnTensor(segCanvas, gamma)
  if (!preparedTensor) return { text: '', confidence: 0 }

  const tensor = new ort.Tensor('float32', preparedTensor.data, [1, 1, IMG_H, preparedTensor.width])
  try {
    const results = await withTimeout(session.run({ input: tensor }), INFERENCE_TIMEOUT_MS, label)
    const outTensor = results.output
    try {
      const dims = outTensor.dims
      const decoded = decodeCtcBeam(
        outTensor.data as Float32Array,
        Number(dims[1]),
        Number(dims[2]),
        vocab,
        6
      )
      return { text: cleanOcrText(decoded.text), confidence: decoded.confidence }
    } finally {
      outTensor.dispose?.()
    }
  } finally {
    tensor.dispose?.()
  }
}

export async function runBenguNetOcr(
  prepared: CrnnPreparedPair,
  onProgress?: (update: OcrProgressUpdate) => void,
  isPreCropped: boolean = false
): Promise<BenguNetPrediction> {
  if (!prepared.hasInk) {
    return { text: '', confidence: 0, charCount: 0, lineCount: 0 }
  }

  const lines = detectTextLinesFromComponents(
    prepared.binaryData,
    prepared.width,
    prepared.height,
    isPreCropped
  )
  if (lines.length === 0) {
    return { text: '', confidence: 0, charCount: 0, lineCount: 0 }
  }

  const { session, vocab } = await getBenguNetSession(onProgress)
  await yieldToMain()

  const lineTexts: string[] = []
  let confWeightedSum = 0
  let totalChars = 0

  for (let i = 0; i < lines.length; i++) {
    const rect = lines[i]
    const stepPct = 55 + Math.round(((i + 1) / lines.length) * 35) // 55 -> 90
    onProgress?.({
      status: 'recognizing',
      progress: stepPct,
      message: `BengüCRNN satır ${i + 1}/${lines.length} çözümleniyor...`
    })
    await yieldToMain()

    const padX = Math.max(10, Math.round(rect.h * 0.22))
    const padY = Math.max(8, Math.round(rect.h * 0.18))
    const rx = Math.max(0, rect.x - padX)
    const ry = Math.max(0, rect.y - padY)
    const rx2 = Math.min(prepared.width, rect.x + rect.w + padX)
    const ry2 = Math.min(prepared.height, rect.y + rect.h + padY)
    const rw = rx2 - rx
    const rh = ry2 - ry
    if (rw < 12 || rh < 10) continue

    const skewDeg = estimateLineSkewAngle(prepared.binaryData, prepared.width, rx, ry, rw, rh)
    const lineCanvas = buildCleanLineCanvas(prepared.grayData, prepared.width, rx, ry, rw, rh, skewDeg)
    if (!lineCanvas) continue

    const segments = splitLongLineIfNeeded(lineCanvas)
    const segTexts: string[] = []
    let segConfSum = 0
    let segCharCount = 0

    for (const segCanvas of segments) {
      let best = await runSingleSegmentInference(session, vocab, segCanvas, `Satır ${i + 1} çıkarımı`, 1.0)
      // İnce/soluk veya zor el yazılarında güven < %86 ise koyulaştırılmış 2. geçişle doğrulamayı artır
      if (best.confidence < 86) {
        const darker = await runSingleSegmentInference(session, vocab, segCanvas, `Satır ${i + 1} koyu geçiş`, 1.55)
        if (
          isPlausibleOcrText(darker.text, darker.confidence) &&
          (!isPlausibleOcrText(best.text, best.confidence) || darker.confidence > best.confidence)
        ) {
          best = darker
        }
      }

      if (isPlausibleOcrText(best.text, best.confidence)) {
        segTexts.push(best.text)
        segConfSum += best.confidence * Math.max(1, best.text.length)
        segCharCount += best.text.length
      }
    }

    if (segTexts.length > 0) {
      lineTexts.push(segTexts.join(' '))
      confWeightedSum += segConfSum
      totalChars += segCharCount
    }
  }

  const combined = cleanOcrText(lineTexts.join(' '))
  const avgConfidence = totalChars > 0 ? Math.round(confWeightedSum / totalChars) : 0

  if (!isPlausibleOcrText(combined, avgConfidence)) {
    return { text: '', confidence: 0, charCount: 0, lineCount: 0 }
  }

  return {
    text: combined,
    confidence: avgConfidence,
    charCount: combined.length,
    lineCount: lineTexts.length
  }
}
