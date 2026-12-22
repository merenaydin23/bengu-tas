/**
 * ============================================================================
 * Bengü Taş — Türkçe Büyük Ünlü Uyumu Çözümleyici (Domain Layer)
 * ----------------------------------------------------------------------------
 * Görevi: Her kelimedeki kalın (a, ı, o, u) ve ince (e, i, ö, ü) ünlüleri
 * analiz ederek Orhun alfabesinde kalın veya ince ünsüz damga seçimini belirler.
 * ============================================================================
 */

export type VowelHarmony = 'back' | 'front'

export const BACK_VOWELS = new Set(['a', 'ı', 'o', 'u'])
export const FRONT_VOWELS = new Set(['e', 'i', 'ö', 'ü'])

/**
 * Türkçe metni tr-TR yerel kuralına göre küçük harfe çevirir.
 * "IŞIK" -> "ışık", "İSTANBUL" -> "istanbul"
 */
export function normalizeTurkish(text: string): string {
  if (!text) return ''
  return text.toLocaleLowerCase('tr-TR').trim()
}

/**
 * Bir kelimenin kalın mı (back) yoksa ince mi (front) ünlü uyumuna sahip olduğunu tespit eder.
 */
export function detectWordHarmony(word: string): VowelHarmony {
  const normalized = normalizeTurkish(word)
  for (const char of normalized) {
    if (BACK_VOWELS.has(char)) return 'back'
    if (FRONT_VOWELS.has(char)) return 'front'
  }
  return 'front'
}

/**
 * Kelime içindeki her bir pozisyon için en yakın geçerli ünlü uyumunu belirler.
 */
export function getPositionHarmony(word: string, index: number, defaultHarmony: VowelHarmony): VowelHarmony {
  const normalized = normalizeTurkish(word)

  for (let i = index; i < normalized.length; i++) {
    const char = normalized[i]
    if (BACK_VOWELS.has(char)) return 'back'
    if (FRONT_VOWELS.has(char)) return 'front'
  }

  for (let i = index; i >= 0; i--) {
    const char = normalized[i]
    if (BACK_VOWELS.has(char)) return 'back'
    if (FRONT_VOWELS.has(char)) return 'front'
  }

  return defaultHarmony
}
