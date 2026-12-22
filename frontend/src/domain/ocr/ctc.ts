/**
 * ============================================================================
 * Bengü Taş — Saf CTC Prefix Beam Search Kod Çözücü ve Halüsinasyon Kilidi
 * ----------------------------------------------------------------------------
 * Görevi: CRNN modelinin ürettiği [T × 83] olasılık matrisini CTC Beam Search
 * ile Türkçe metne çözer; düşük güvenli veya anlamsız tekrarlı halüsinasyonları
 * (isPlausibleOcrText) tarayıcıdan tamamen bağımsız saf mantıkla reddeder.
 * ============================================================================
 */

export function cleanOcrText(raw: string): string {
  if (!raw) return ''

  let text = raw
    .replace(/[~`^_{|}[\]\\<>=+*#@$%]/g, '')
    .replace(/([A-Za-zÇĞİÖŞÜçğıöşü])[\.\-_/]+(?=[A-Za-zÇĞİÖŞÜçğıöşü])/g, '$1')
    .replace(/([A-Za-zÇĞİÖŞÜçğıöşü])[\.\-_/]+(?=[A-Za-zÇĞİÖŞÜçğıöşü])/g, '$1')

  text = text
    .split(/\s+/)
    .map((word) => {
      if (/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(word) && /\d/.test(word)) {
        return word
          .replace(/1/g, 'İ')
          .replace(/0/g, 'O')
          .replace(/5/g, 'S')
          .replace(/8/g, 'B')
      }
      return word
    })
    .join(' ')

  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim()
}

/**
 * Halüsinasyon (uydurma metin) reddedici alan kuralı:
 * Boş kâğıt, defter çizgisi veya arka plan dokusundan üretilen anlamsız
 * noktalama, düşük güvenli tek harf veya boşluksuz rastgele dizileri eler.
 */
export function isPlausibleOcrText(raw: string, confidence: number): boolean {
  const text = raw.trim()
  if (!text) return false

  const compact = text.replace(/\s+/g, '')
  if (!compact) return false

  const alnumMatches = compact.match(/[A-Za-zÇĞİÖŞÜçğıöşü0-9]/g)
  const alnumCount = alnumMatches ? alnumMatches.length : 0
  if (alnumCount === 0) return false

  // Çoğunluk noktalama/sembol ise halüsinasyondur
  if (alnumCount / compact.length < 0.6) return false

  // 4+ kez aynı karakterin tekrarı (ör. 'mmmm', 'iiii', 'llll') tipik gürültüdür
  if (/(.)\1{3,}/.test(compact.toLowerCase())) return false

  // Kısa çıktılar daha yüksek güven eşiği ister (gerçek yazı %80-100, gürültü %45-70)
  if (alnumCount === 1 && confidence < 88) return false
  if (alnumCount === 2 && confidence < 76) return false
  if (alnumCount === 3 && confidence < 68) return false

  // Genel minimum güven eşiği
  if (confidence < 62) return false

  // Boşluksuz çok uzun ve orta-düşük güvenli çıktı genelde defter çizgisi gürültüsüdür
  if (compact.length >= 14 && !text.includes(' ') && confidence < 82) return false

  return true
}

function logSumExp(a: number, b: number): number {
  if (a === -Infinity) return b
  if (b === -Infinity) return a
  return a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b))
}

/**
 * CTC Prefix Beam Search (beamWidth = 6) + Güven Skoru Hesaplama
 */
export function decodeCtcBeam(
  logits: Float32Array,
  timeSteps: number,
  numClasses: number,
  vocab: string[],
  beamWidth: number = 6
): { text: string; confidence: number; charCount: number } {
  let beams = new Map<string, { pb: number; pnb: number }>()
  beams.set('', { pb: 0, pnb: -Infinity })

  let greedyProbSum = 0
  let greedyEmitted = 0
  let prevGreedyIdx = -1

  for (let t = 0; t < timeSteps; t++) {
    const offset = t * numClasses
    let maxLogit = -Infinity
    let maxIdx = 0
    for (let c = 0; c < numClasses; c++) {
      const v = logits[offset + c]
      if (v > maxLogit) {
        maxLogit = v
        maxIdx = c
      }
    }

    let expSum = 0
    const logProbs = new Float32Array(numClasses)
    for (let c = 0; c < numClasses; c++) {
      expSum += Math.exp(logits[offset + c] - maxLogit)
    }
    const logZ = maxLogit + Math.log(expSum)
    for (let c = 0; c < numClasses; c++) {
      logProbs[c] = logits[offset + c] - logZ
    }

    if (maxIdx !== 0 && maxIdx !== prevGreedyIdx) {
      greedyProbSum += Math.exp(logProbs[maxIdx])
      greedyEmitted++
    }
    prevGreedyIdx = maxIdx

    const topTokens: number[] = [0]
    const candidates: { idx: number; lp: number }[] = []
    for (let c = 1; c < numClasses; c++) {
      if (logProbs[c] > -6.0) {
        candidates.push({ idx: c, lp: logProbs[c] })
      }
    }
    candidates.sort((a, b) => b.lp - a.lp)
    for (let k = 0; k < Math.min(5, candidates.length); k++) {
      topTokens.push(candidates[k].idx)
    }

    const nextBeams = new Map<string, { pb: number; pnb: number }>()
    const ensureBeam = (key: string) => {
      let entry = nextBeams.get(key)
      if (!entry) {
        entry = { pb: -Infinity, pnb: -Infinity }
        nextBeams.set(key, entry)
      }
      return entry
    }

    for (const [prefix, probs] of beams.entries()) {
      const pTotal = logSumExp(probs.pb, probs.pnb)

      const bBlank = ensureBeam(prefix)
      bBlank.pb = logSumExp(bBlank.pb, pTotal + logProbs[0])

      for (let ti = 1; ti < topTokens.length; ti++) {
        const c = topTokens[ti]
        const ch = vocab[c] || ''
        if (!ch) continue
        const lp = logProbs[c]

        const lastChar = prefix.length > 0 ? prefix[prefix.length - 1] : ''
        if (ch === lastChar) {
          const bSame = ensureBeam(prefix)
          bSame.pnb = logSumExp(bSame.pnb, probs.pnb + lp)

          const bExt = ensureBeam(prefix + ch)
          bExt.pnb = logSumExp(bExt.pnb, probs.pb + lp)
        } else {
          const bExt = ensureBeam(prefix + ch)
          bExt.pnb = logSumExp(bExt.pnb, pTotal + lp)
        }
      }
    }

    const sorted = Array.from(nextBeams.entries())
      .map(([k, v]) => ({ key: k, val: v, score: logSumExp(v.pb, v.pnb) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, beamWidth)

    beams = new Map(sorted.map((s) => [s.key, s.val]))
  }

  let bestText = ''
  let bestScore = -Infinity
  for (const [prefix, probs] of beams.entries()) {
    const sc = logSumExp(probs.pb, probs.pnb)
    if (sc > bestScore) {
      bestScore = sc
      bestText = prefix
    }
  }

  const trimmed = bestText.trim()
  const avgConf = greedyEmitted > 0 ? Math.round((greedyProbSum / greedyEmitted) * 100) : 0
  return {
    text: trimmed,
    confidence: avgConf,
    charCount: trimmed.length
  }
}
