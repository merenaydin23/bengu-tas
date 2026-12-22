/**
 * ============================================================================
 * Bengü Taş — Latin -> Göktürk Alfabesi Dönüştürme Motoru (Domain Layer)
 * ----------------------------------------------------------------------------
 * Görevi: Verilen Türkçe metni ünlü uyumu, çift-harf (digraf) ve yazım yönü
 * kurallarına göre resmi Unicode Old Turkic (U+10C00–U+10C4F) dizisine çevirir.
 * ============================================================================
 */

import { WORD_SEPARATORS } from './mapping'
import { ApproximationNotice, ConversionMode, transliterateWord } from './phonetic-engine'

export type { ConversionMode, ApproximationNotice }
export type WritingDirection = 'rtl' | 'ltr'
export type SeparatorStyle = 'two_dot' | 'colon' | 'space'

export interface ConvertOptions {
  mode?: ConversionMode
  direction?: WritingDirection
  separator?: SeparatorStyle
}

export interface ConversionResult {
  originalText: string
  gokturkText: string
  mode: ConversionMode
  direction: WritingDirection
  hasApproximations: boolean
  approximations: ApproximationNotice[]
  notes: string[]
}

const SEPARATOR_MAP: Record<SeparatorStyle, string> = {
  two_dot: WORD_SEPARATORS.TWO_DOT,
  colon: WORD_SEPARATORS.COLON,
  space: WORD_SEPARATORS.SPACE
}

export function convertToGokturk(
  inputText: string,
  options: ConvertOptions = {}
): ConversionResult {
  const mode = options.mode || 'student'
  const direction = options.direction || 'rtl'
  const separator = options.separator || 'two_dot'

  if (!inputText || !inputText.trim()) {
    return {
      originalText: inputText || '',
      gokturkText: '',
      mode,
      direction,
      hasApproximations: false,
      approximations: [],
      notes: []
    }
  }

  const sepChar = SEPARATOR_MAP[separator]
  const approximations: ApproximationNotice[] = []
  const notes: string[] = []

  if (mode === 'orkhon') {
    notes.push('Orhun Usulü: Orta hece ünlüleri ve birleşik işaretler (lt, nt, nç, ny) eğitsel yaklaşımla uygulanmıştır.')
  }

  const convertedLines = inputText.split(/\r?\n/).map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return ''
    return trimmed
      .split(/\s+/)
      .map((w) => {
        const res = transliterateWord(w, mode)
        approximations.push(...res.approximations)
        return res.gokturkWord
      })
      .join(sepChar)
  })

  const uniqueApproximations = Array.from(
    new Map(approximations.map((a) => [a.latinChar, a])).values()
  )

  return {
    originalText: inputText,
    gokturkText: convertedLines.join('\n'),
    mode,
    direction,
    hasApproximations: uniqueApproximations.length > 0,
    approximations: uniqueApproximations,
    notes
  }
}
