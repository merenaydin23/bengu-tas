import { describe, it, expect } from 'vitest'
import { decodeCtcBeam, cleanOcrText } from './ctc'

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
})
