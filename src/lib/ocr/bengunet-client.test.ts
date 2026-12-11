import { describe, it, expect } from 'vitest'
import { decodeCtcBeam } from './bengunet-client'

describe('BengüCRNN CTC Beam Search Decoder', () => {
  const vocab = ['[blank]', 'T', 'Ü', 'R', 'K', ' ']

  it('collapses repeated frames and ignores blanks correctly', () => {
    // 5 zaman adımı: T, T, [blank], Ü, R, K -> "TÜRK"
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
    // T, [blank], T -> "TT"
    const frames = [1, 0, 1]
    const numClasses = vocab.length
    const logits = new Float32Array(frames.length * numClasses).fill(-10)
    frames.forEach((clsIdx, t) => {
      logits[t * numClasses + clsIdx] = 5.0
    })

    const res = decodeCtcBeam(logits, frames.length, numClasses, vocab, 4)
    expect(res.text).toBe('TT')
  })
})
