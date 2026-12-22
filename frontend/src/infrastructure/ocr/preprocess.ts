/**
 * Bengü Taş — Gelişmiş Görüntü Ön İşleme Motoru (FR-IMG v3.0)
 * Büyük/küçük, eğik, mavi/kırmızı kalem, kurşun kalem, gölgeli ve çizgili/kareli defter
 * el yazıları için yüksek dayanıklılığa sahip tek geçişli ön işleme hattı:
 * 1. Renk-duyarlı mürekkep grileştirmesi (mavi/kırmızı tükenmez kalemi güçlendirir)
 * 2. Geniş pencereli aydınlatma normalizasyonu (gölgeyi siler, büyük kalın harflerin içini boşaltmaz)
 * 3. Sınırlandırılmış Otsu + kâğıt-kontrast hibrit eşikleme (segmentasyon maskesi için)
 * 4. Defter çizgisi baskılama ve Türkçe nokta koruyucu (İ, Ö, Ü, Ç, Ş, Ğ) temizlik
 */

export interface CropRect {
  x: number      // 0..1 (göreceli oran)
  y: number      // 0..1 (göreceli oran)
  width: number  // 0..1 (göreceli oran)
  height: number // 0..1 (göreceli oran)
}

export interface PreprocessOptions {
  crop?: CropRect
  maxDimension?: number
  applyThreshold?: boolean
  adaptive?: boolean
  sharpen?: boolean
  autoCropInk?: boolean
  normalizeLighting?: boolean
  skipDataUrl?: boolean
}

export interface CrnnPreparedPair {
  binaryData: Uint8Array
  grayData: Uint8Array
  width: number
  height: number
  hasInk: boolean
}

/**
 * O(N) Integral Image (Summed-Area Table) — (H+1) x (W+1) boyutunda sınır-güvenli tablo.
 */
function computeIntegralImage(
  gray: Float32Array,
  width: number,
  height: number
): Float64Array {
  const stride = width + 1
  const integral = new Float64Array((height + 1) * stride)
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    const srcOff = y * width
    const dstOff = (y + 1) * stride
    const prevOff = y * stride
    for (let x = 0; x < width; x++) {
      rowSum += gray[srcOff + x]
      integral[dstOff + x + 1] = integral[prevOff + x + 1] + rowSum
    }
  }
  return integral
}

function getBoxMean(
  integral: Float64Array,
  width: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const stride = width + 1
  const sum =
    integral[y2 * stride + x2] -
    integral[y1 * stride + x2] -
    integral[y2 * stride + x1] +
    integral[y1 * stride + x1]
  const count = Math.max(1, (x2 - x1) * (y2 - y1))
  return sum / count
}

function computeHistogramPercentile(data: Uint8Array, pct: number): number {
  const hist = new Uint32Array(256)
  for (let i = 0; i < data.length; i++) {
    hist[data[i]]++
  }
  const target = Math.floor((pct / 100) * Math.max(1, data.length - 1))
  let acc = 0
  for (let v = 0; v < 256; v++) {
    acc += hist[v]
    if (acc > target) return v
  }
  return 255
}

function computeOtsuThreshold(data: Uint8Array): number {
  const hist = new Uint32Array(256)
  for (let i = 0; i < data.length; i++) {
    hist[data[i]]++
  }
  const total = data.length
  let sumTotal = 0
  for (let t = 0; t < 256; t++) {
    sumTotal += t * hist[t]
  }

  let sumB = 0
  let wB = 0
  let maxVar = -1
  let bestT = 180

  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sumTotal - sumB) / wF
    const diff = mB - mF
    const betweenVar = wB * wF * diff * diff
    if (betweenVar > maxVar) {
      maxVar = betweenVar
      bestT = t
    }
  }
  return bestT
}

/**
 * CRNN için tek geçişte hem aydınlatma-normalize gri tonlama hem de temiz ikili segmentasyon maskesi üretir.
 * Büyük harflerin içini boşaltmaz, Türkçe nokta/çengel işaretlerini (İ, Ö, Ü, Ç, Ş, Ğ) korur.
 */
export function prepareCrnnInputs(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  options: { crop?: CropRect; maxDimension?: number } = {}
): CrnnPreparedPair {
  const maxDim = options.maxDimension || 960

  let srcWidth = 0
  let srcHeight = 0
  if (source instanceof HTMLVideoElement) {
    srcWidth = source.videoWidth || source.clientWidth
    srcHeight = source.videoHeight || source.clientHeight
  } else {
    srcWidth = source.width
    srcHeight = source.height
  }

  if (srcWidth === 0 || srcHeight === 0) {
    throw new Error('Kaynak görüntü boyutları sıfır veya geçersiz.')
  }

  const crop = options.crop || { x: 0, y: 0, width: 1, height: 1 }
  const cropX = Math.max(0, Math.floor(crop.x * srcWidth))
  const cropY = Math.max(0, Math.floor(crop.y * srcHeight))
  const cropW = Math.max(1, Math.min(srcWidth - cropX, Math.floor(crop.width * srcWidth)))
  const cropH = Math.max(1, Math.min(srcHeight - cropY, Math.floor(crop.height * srcHeight)))

  const scale = Math.min(1, maxDim / Math.max(cropW, cropH))
  const width = Math.max(16, Math.floor(cropW * scale))
  const height = Math.max(16, Math.floor(cropH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new Error('Canvas 2D context alınamadı.')
  }

  ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, width, height)
  const rgba = ctx.getImageData(0, 0, width, height).data
  const pixelCount = width * height

  // 1. Renk-duyarlı mürekkep grileştirmesi (mavi/kırmızı kalem kontrastını yükseltir)
  const rawGray = new Float32Array(pixelCount)
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4
    const r = rgba[o]
    const g = rgba[o + 1]
    const b = rgba[o + 2]
    const luma = 0.299 * r + 0.587 * g + 0.114 * b
    const minCh = r < g ? (r < b ? r : b) : (g < b ? g : b)
    rawGray[i] = 0.65 * luma + 0.35 * minCh
  }

  // 2. Geniş pencereli aydınlatma normalizasyonu (büyük kalın harfleri bozmadan gölgeyi kaldırır)
  const integral = computeIntegralImage(rawGray, width, height)
  const bgWin = Math.max(64, Math.floor(Math.max(width, height) / 4.2))
  const half = Math.floor(bgWin / 2)

  const grayData = new Uint8Array(pixelCount)
  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - half)
    const y2 = Math.min(height, y + half + 1)
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - half)
      const x2 = Math.min(width, x + half + 1)
      const localBg = Math.max(55, getBoxMean(integral, width, x1, y1, x2, y2))
      const norm = Math.round((rawGray[rowOff + x] / localBg) * 242)
      grayData[rowOff + x] = norm < 0 ? 0 : norm > 255 ? 255 : norm
    }
  }

  // 3. Boş kâğıt / hafif kırışıklık hızlı kontrolü (gerçek mürekkep düşüşü en az 42 birim)
  const p90 = computeHistogramPercentile(grayData, 90)
  const probeCut = p90 - 42
  let darkProbeCount = 0
  for (let i = 0; i < pixelCount; i++) {
    if (grayData[i] <= probeCut) darkProbeCount++
  }

  const binaryData = new Uint8Array(pixelCount)
  binaryData.fill(255)

  if (darkProbeCount < 25) {
    return { binaryData, grayData, width, height, hasInk: false }
  }

  // 4. Hibrit Sınırlandırılmış Otsu + Kâğıt Kontrast Eşiklemesi
  const otsuT = computeOtsuThreshold(grayData)
  const clampedOtsu = Math.max(115, Math.min(202, otsuT))
  const darkCut = Math.min(clampedOtsu, Math.max(85, p90 - 38))

  for (let i = 0; i < pixelCount; i++) {
    if (grayData[i] <= darkCut) {
      binaryData[i] = 0
    }
  }

  // 5. Defter yatay çizgi baskılama (tüm satırı kaplayan ince yatay çizgileri sil)
  const rowInk = new Int32Array(height)
  const ruledThreshold = Math.floor(width * 0.58)
  for (let y = 0; y < height; y++) {
    let count = 0
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      if (binaryData[rowOff + x] === 0) count++
    }
    rowInk[y] = count
  }

  for (let y = 0; y < height; y++) {
    if (rowInk[y] > ruledThreshold) {
      let thickRows = 0
      for (let ny = Math.max(0, y - 5); ny <= Math.min(height - 1, y + 5); ny++) {
        if (rowInk[ny] > ruledThreshold) thickRows++
      }
      if (y === 0 || y === height - 1 || thickRows <= 6) {
        const rowOff = y * width
        for (let x = 0; x < width; x++) {
          binaryData[rowOff + x] = 255
        }
      }
    }
  }

  return { binaryData, grayData, width, height, hasInk: true }
}

/**
 * İkili (Binarized) görüntüdeki gerçek yazı alanını (mürekkep sınırlarını) bulur.
 */
export function findInkBoundingBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  padding: number = 24
): { x: number; y: number; width: number; height: number; inkPixelCount: number } | null {
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  let inkCount = 0

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width
    for (let x = 0; x < width; x++) {
      if (data[(rowOffset + x) * 4] < 128) {
        inkCount++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (inkCount < 25 || maxX <= minX || maxY <= minY) {
    return null
  }

  const paddedMinX = Math.max(0, minX - padding)
  const paddedMinY = Math.max(0, minY - padding)
  const paddedMaxX = Math.min(width, maxX + padding)
  const paddedMaxY = Math.min(height, maxY + padding)

  return {
    x: paddedMinX,
    y: paddedMinY,
    width: paddedMaxX - paddedMinX,
    height: paddedMaxY - paddedMinY,
    inkPixelCount: inkCount
  }
}

/**
 * Tesseract ve genel Canvas tüketicileri için geriye dönük uyumlu ön işleme fonksiyonu.
 */
export async function preprocessImage(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  options: PreprocessOptions = {}
): Promise<{ processedCanvas: HTMLCanvasElement; dataUrl: string; hasInk: boolean }> {
  const applyThreshold = options.applyThreshold !== false
  const autoCropInk = options.autoCropInk === true

  const pair = prepareCrnnInputs(source, {
    crop: options.crop,
    maxDimension: options.maxDimension || 1200
  })

  const { width, height, binaryData, grayData, hasInk } = pair

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new Error('Canvas 2D context alınamadı.')
  }

  const imgData = ctx.createImageData(width, height)
  const out = imgData.data
  const srcBuf = applyThreshold ? binaryData : grayData
  for (let i = 0; i < srcBuf.length; i++) {
    const v = srcBuf[i]
    const o = i * 4
    out[o] = v
    out[o + 1] = v
    out[o + 2] = v
    out[o + 3] = 255
  }

  ctx.putImageData(imgData, 0, 0)

  if (applyThreshold && autoCropInk && hasInk) {
    const inkBox = findInkBoundingBox(out, width, height, 24)
    if (inkBox && inkBox.width > 20 && inkBox.height > 15) {
      const croppedCanvas = document.createElement('canvas')
      croppedCanvas.width = inkBox.width
      croppedCanvas.height = inkBox.height
      const cropCtx = croppedCanvas.getContext('2d')
      if (cropCtx) {
        cropCtx.drawImage(
          canvas,
          inkBox.x, inkBox.y, inkBox.width, inkBox.height,
          0, 0, inkBox.width, inkBox.height
        )
        return {
          processedCanvas: croppedCanvas,
          dataUrl: options.skipDataUrl ? '' : croppedCanvas.toDataURL('image/png'),
          hasInk: true
        }
      }
    }
  }

  return {
    processedCanvas: canvas,
    dataUrl: options.skipDataUrl ? '' : canvas.toDataURL('image/png'),
    hasInk
  }
}
