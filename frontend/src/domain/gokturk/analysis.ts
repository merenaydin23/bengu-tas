/**
 * Bengü Taş — Şeffaf Göktürkçe Dönüşüm & Ses Analizi Motoru (Domain)
 * Tek merkezli phonetic-engine çıktısını kelime analiz kartlarına dönüştürür (DRY).
 */

import { ConversionMode, RuneAnalysisItem, transliterateWord } from './phonetic-engine'
import { VowelHarmony } from './harmony'

export type { RuneAnalysisItem }

export interface WordAnalysis {
  word: string
  gokturkWord: string
  harmony: VowelHarmony
  items: RuneAnalysisItem[]
}

export function analyzeGokturkConversion(
  text: string,
  mode: ConversionMode = 'student'
): WordAnalysis[] {
  if (!text || !text.trim()) return []

  return text
    .trim()
    .split(/\s+/)
    .map((rawWord) => transliterateWord(rawWord, mode))
    .filter((res) => res.items.length > 0)
    .map(({ word, gokturkWord, harmony, items }) => ({
      word,
      gokturkWord,
      harmony,
      items
    }))
}
