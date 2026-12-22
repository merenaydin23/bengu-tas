/**
 * ============================================================================
 * Bengü Taş — CTC Beam Search & Halüsinasyon Kilidi Birim Testleri (Vitest)
 * ----------------------------------------------------------------------------
 * Görevi: CTC boşluk/tekrar daraltma, Türkçe noktalı karakter çözümü ve boş
 * yüzeylerde uydurma metin reddi kurallarını otomatik testlerle doğrular.
 * ============================================================================
 */

import { describe, it, expect } from 'vitest'
import { decodeCtcBeam, cleanOcrText, isPlausibleOcrText } from './ctc'

describe('BengüCRNN CTC Beam Search Decoder', () => {
  const vocab = ['[blank]', 'T', 'Ü', 'R', 'K', ' ']

  it('collapses repeated frames and ignores blanks correctly', () => {
    const frames = [1, 1, 0, 2, 3, 4]
    const numClasses = vocab.length
    const logits = new Float32Array(frames.length * numClasses).fill(-10)
    frames.forEach((clsIdx, t) => {
      logits[t * numClasses + clsIdx] = 5.0
    })

    const res = decodeCtcBeam(logits, frames.length, numClasses, vocab, 4)
    expect(res.text).toBe('TÜRK')
    expect(res.confidence).toBeGreaterThan(95)
    expect(res.charCount).toBe(4)
  })

  it('separates consecutive identical characters when divided by blank', () => {
    const frames = [1, 0, 1]
    const numClasses = vocab.length
    const logits = new Float32Array(frames.length * numClasses).fill(-10)
    frames.forEach((clsIdx, t) => {
      logits[t * numClasses + clsIdx] = 5.0
    })

    const res = decodeCtcBeam(logits, frames.length, numClasses, vocab, 4)
    expect(res.text).toBe('TT')
  })

  it('cleans OCR noise and numeric confusion inside Turkish words', () => {
    expect(cleanOcrText('B1LGE  T.Ü.R.K')).toBe('BİLGE TÜRK')
  })

  it('rejects hallucinations while accepting real Turkish handwriting outputs', () => {
    expect(isPlausibleOcrText('TÜRK', 96)).toBe(true)
    expect(isPlausibleOcrText('BİLGE KAĞAN', 82)).toBe(true)
    expect(isPlausibleOcrText('öğrenci', 74)).toBe(true)
    expect(isPlausibleOcrText('A', 92)).toBe(true)

    // Hallucinations / noise must be rejected
    expect(isPlausibleOcrText('', 100)).toBe(false)
    expect(isPlausibleOcrText('...---', 95)).toBe(false)
    expect(isPlausibleOcrText('i', 75)).toBe(false)
    expect(isPlausibleOcrText('E 5', 65)).toBe(false)
    expect(isPlausibleOcrText('mmmm', 90)).toBe(false)
    expect(isPlausibleOcrText('dnsuşıterçığmeik.!', 69)).toBe(false)
    expect(isPlausibleOcrText('oavesras', 55)).toBe(false)
  })
})
