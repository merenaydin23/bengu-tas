/**
 * ============================================================================
 * Bengü Taş — Göktürkçe Dönüşüm & Ünlü Uyumu Birim Testleri (Vitest)
 * ----------------------------------------------------------------------------
 * Görevi: Kalın/ince ünlü uyumu, özel damga birleşimleri (TÜRK, BENGÜ TAŞ,
 * BİLGE KAĞAN vb.) ve ters yön yazım doğruluğunu otomatik olarak doğrular.
 * ============================================================================
 */

import { describe, it, expect } from 'vitest'
import { convertToGokturk } from './convert'
import { analyzeGokturkConversion } from './analysis'
import { RUNES } from './mapping'
import { detectWordHarmony, normalizeTurkish } from './harmony'
import { verifyAllCodePoints } from '../../../scripts/verify-mapping'

describe('Unicode Mapping & Verification', () => {
  it('all defined code points fall into Old Turkic Unicode block (U+10C00 - U+10C4F)', () => {
    expect(verifyAllCodePoints()).toBe(true)
  })
})

describe('Turkish Normalization & Vowel Harmony', () => {
  it('correctly handles Turkish I and İ uppercase-to-lowercase conversion', () => {
    expect(normalizeTurkish('IŞIK')).toBe('ışık')
    expect(normalizeTurkish('İSTANBUL')).toBe('istanbul')
    expect(normalizeTurkish('TÜRK')).toBe('türk')
  })

  it('detects back (kalın) vowel harmony', () => {
    expect(detectWordHarmony('taş')).toBe('back')
    expect(detectWordHarmony('kağan')).toBe('back')
    expect(detectWordHarmony('balık')).toBe('back')
    expect(detectWordHarmony('kutlu')).toBe('back')
  })

  it('detects front (ince) vowel harmony', () => {
    expect(detectWordHarmony('tengri')).toBe('front')
    expect(detectWordHarmony('türk')).toBe('front')
    expect(detectWordHarmony('bilge')).toBe('front')
    expect(detectWordHarmony('kül')).toBe('front')
  })
})

describe('Göktürk Conversion & Analysis Single-Source Parity', () => {
  it('converts reference word "Türk" accurately', () => {
    const result = convertToGokturk('Türk')
    expect(result.gokturkText).toBe(
      RUNES.ORKHON_AET.char +
        RUNES.ORKHON_OE.char +
        RUNES.ORKHON_AER.char +
        RUNES.ORKHON_OEK.char
    )
  })

  it('converts reference word "Tengri" / "Teŋri" accurately', () => {
    const result = convertToGokturk('Tengri')
    expect(result.gokturkText).toBe(
      RUNES.ORKHON_AET.char +
        RUNES.ORKHON_A.char +
        RUNES.ORKHON_ENG.char +
        RUNES.ORKHON_AER.char +
        RUNES.ORKHON_I.char
    )
  })

  it('produces identical Göktürk words between convertToGokturk and analyzeGokturkConversion', () => {
    const words = ['Türk', 'Kağan', 'Bilge', 'Ant', 'Altı']
    for (const mode of ['student', 'orkhon'] as const) {
      for (const word of words) {
        const converted = convertToGokturk(word, { mode }).gokturkText
        const analyzed = analyzeGokturkConversion(word, mode)[0]?.gokturkWord
        expect(analyzed).toBe(converted)
      }
    }
  })

  it('distinguishes back and front consonants (e.g., taş vs tek)', () => {
    const resTas = convertToGokturk('taş')
    expect(resTas.gokturkText).toContain(RUNES.ORKHON_AT.char)

    const resTek = convertToGokturk('tek')
    expect(resTek.gokturkText).toContain(RUNES.ORKHON_AET.char)
    expect(resTek.gokturkText).toContain(RUNES.ORKHON_AEK.char)
  })

  it('handles compound runes in Orhun mode (lt, nt, nç, ny)', () => {
    expect(convertToGokturk('ant', { mode: 'orkhon' }).gokturkText).toContain(RUNES.ORKHON_ENT.char)
    expect(convertToGokturk('alt', { mode: 'orkhon' }).gokturkText).toContain(RUNES.ORKHON_ELT.char)
    expect(convertToGokturk('inçü', { mode: 'orkhon' }).gokturkText).toContain(RUNES.ORKHON_ENC.char)
  })

  it('gracefully handles empty input', () => {
    const res = convertToGokturk('')
    expect(res.gokturkText).toBe('')
  })
})
