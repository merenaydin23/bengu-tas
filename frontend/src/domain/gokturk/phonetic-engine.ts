/**
 * ============================================================================
 * Bengü Taş — Tek Merkezli Göktürk Fonetik Kural Motoru (Domain Layer / DRY)
 * ----------------------------------------------------------------------------
 * Görevi: Latin Türkçe kelimeleri hece/digraf (nt, nç, lt, ny, ık, ok, ük vb.)
 * ve ünlü uyumu kurallarına göre parçalayarak karşılık gelen Orhun damgalarını üretir.
 * ============================================================================
 */

import { detectWordHarmony, getPositionHarmony, normalizeTurkish, VowelHarmony } from './harmony'
import { RUNES } from './mapping'

export type ConversionMode = 'student' | 'orkhon'

export interface RuneAnalysisItem {
  latin: string
  rune: string
  runeName: string
  ruleTitle: string
  explanation: string
  harmonyType: 'back' | 'front' | 'neutral' | 'compound' | 'approximated'
}

export interface ApproximationNotice {
  latinChar: string
  mappedRune: string
  reason: string
}

export interface TransliteratedWord {
  word: string
  gokturkWord: string
  harmony: VowelHarmony
  items: RuneAnalysisItem[]
  approximations: ApproximationNotice[]
}

interface DualConsonantRule {
  latin: string
  backRune: string
  frontRune: string
  backName: string
  frontName: string
}

interface SingleConsonantRule {
  latin: string
  rune: string
  runeName: string
  explanation: string
}

interface ApproximationRule {
  latin: string
  runeBack: string
  runeFront: string
  nameBack: string
  nameFront: string
  reason: string
}

const COMPOUND_RULES: Record<string, { rune: string; runeName: string; explanation: string }> = {
  lt: {
    rune: RUNES.ORKHON_ELT.char,
    runeName: 'Elt Bileşik Damgası',
    explanation: '"L" ve "T" ünsüzleri yan yana geldiğinde özel tek damga kullanılır.'
  },
  nt: {
    rune: RUNES.ORKHON_ENT.char,
    runeName: 'Ent Bileşik Damgası',
    explanation: '"N" ve "T" ünsüzleri Orhun yazıtlarında birleşik damgayla gösterilir.'
  },
  nç: {
    rune: RUNES.ORKHON_ENC.char,
    runeName: 'Enç Bileşik Damgası',
    explanation: '"N" ve "Ç" ünsüzleri Orhun yazıtlarında tek birleşik damgayla yazılır.'
  },
  nc: {
    rune: RUNES.ORKHON_ENC.char,
    runeName: 'Enç Bileşik Damgası',
    explanation: '"N" ve "C/Ç" ünsüzleri Orhun yazıtlarında tek birleşik damgayla yazılır.'
  },
  ny: {
    rune: RUNES.ORKHON_ENY.char,
    runeName: 'Eny Bileşik Damgası',
    explanation: '"N" ve "Y" ünsüzleri Orhun yazıtlarında tek birleşik damgayla yazılır.'
  }
}

const DUAL_CONSONANTS: Record<string, DualConsonantRule> = {
  b: {
    latin: 'B',
    backRune: RUNES.ORKHON_AB.char,
    frontRune: RUNES.ORKHON_AEB.char,
    backName: `Kalın Eb (${RUNES.ORKHON_AB.char})`,
    frontName: `İnce Eb (${RUNES.ORKHON_AEB.char})`
  },
  d: {
    latin: 'D',
    backRune: RUNES.ORKHON_AD.char,
    frontRune: RUNES.ORKHON_AED.char,
    backName: `Kalın Ad (${RUNES.ORKHON_AD.char})`,
    frontName: `İnce Ed (${RUNES.ORKHON_AED.char})`
  },
  t: {
    latin: 'T',
    backRune: RUNES.ORKHON_AT.char,
    frontRune: RUNES.ORKHON_AET.char,
    backName: `Kalın At (${RUNES.ORKHON_AT.char})`,
    frontName: `İnce Et (${RUNES.ORKHON_AET.char})`
  },
  g: {
    latin: 'G',
    backRune: RUNES.ORKHON_AG.char,
    frontRune: RUNES.ORKHON_AEG.char,
    backName: `Kalın Ag (${RUNES.ORKHON_AG.char})`,
    frontName: `İnce Eg (${RUNES.ORKHON_AEG.char})`
  },
  ğ: {
    latin: 'Ğ',
    backRune: RUNES.ORKHON_AG.char,
    frontRune: RUNES.ORKHON_AEG.char,
    backName: `Kalın Ağ (${RUNES.ORKHON_AG.char})`,
    frontName: `İnce Eğ (${RUNES.ORKHON_AEG.char})`
  },
  l: {
    latin: 'L',
    backRune: RUNES.ORKHON_AL.char,
    frontRune: RUNES.ORKHON_AEL.char,
    backName: `Kalın Al (${RUNES.ORKHON_AL.char})`,
    frontName: `İnce El (${RUNES.ORKHON_AEL.char})`
  },
  n: {
    latin: 'N',
    backRune: RUNES.ORKHON_AN.char,
    frontRune: RUNES.ORKHON_AEN.char,
    backName: `Kalın An (${RUNES.ORKHON_AN.char})`,
    frontName: `İnce En (${RUNES.ORKHON_AEN.char})`
  },
  r: {
    latin: 'R',
    backRune: RUNES.ORKHON_AR.char,
    frontRune: RUNES.ORKHON_AER.char,
    backName: `Kalın Ar (${RUNES.ORKHON_AR.char})`,
    frontName: `İnce Er (${RUNES.ORKHON_AER.char})`
  },
  s: {
    latin: 'S',
    backRune: RUNES.ORKHON_AS.char,
    frontRune: RUNES.ORKHON_AES.char,
    backName: `Kalın As (${RUNES.ORKHON_AS.char})`,
    frontName: `İnce Es (${RUNES.ORKHON_AES.char})`
  },
  y: {
    latin: 'Y',
    backRune: RUNES.ORKHON_AY.char,
    frontRune: RUNES.ORKHON_AEY.char,
    backName: `Kalın Ay (${RUNES.ORKHON_AY.char})`,
    frontName: `İnce Ey (${RUNES.ORKHON_AEY.char})`
  }
}

const NEUTRAL_CONSONANTS: Record<string, SingleConsonantRule> = {
  m: {
    latin: 'M',
    rune: RUNES.ORKHON_EM.char,
    runeName: `Em Damgası (${RUNES.ORKHON_EM.char})`,
    explanation: 'Göktürkçede M sesi için kalın/ince ayrımı yoktur, tek damga kullanılır.'
  },
  p: {
    latin: 'P',
    rune: RUNES.ORKHON_EP.char,
    runeName: `Ep Damgası (${RUNES.ORKHON_EP.char})`,
    explanation: 'P sesi için tek damga kullanılır.'
  },
  ş: {
    latin: 'Ş',
    rune: RUNES.ORKHON_ASH.char,
    runeName: `Eş Damgası (${RUNES.ORKHON_ASH.char})`,
    explanation: 'Ş sesi hem kalın hem ince hecelerde bu damgayla gösterilir.'
  },
  z: {
    latin: 'Z',
    rune: RUNES.ORKHON_EZ.char,
    runeName: `Ez Damgası (${RUNES.ORKHON_EZ.char})`,
    explanation: 'Z sesi hem kalın hem ince hecelerde tek damgayla yazılır.'
  },
  ç: {
    latin: 'Ç',
    rune: RUNES.ORKHON_EC.char,
    runeName: `Eç Damgası (${RUNES.ORKHON_EC.char})`,
    explanation: 'Ç sesi için ortak damga kullanılır.'
  }
}

const APPROXIMATIONS: Record<string, ApproximationRule> = {
  h: {
    latin: 'H',
    runeBack: RUNES.ORKHON_AQ.char,
    runeFront: RUNES.ORKHON_AEK.char,
    nameBack: `Kalın Q (${RUNES.ORKHON_AQ.char})`,
    nameFront: `İnce K (${RUNES.ORKHON_AEK.char})`,
    reason: 'Eski Türkçede "h" sesi yoktur; yerine k/q sesi kullanıldı.'
  },
  v: {
    latin: 'V',
    runeBack: RUNES.ORKHON_AB.char,
    runeFront: RUNES.ORKHON_AEB.char,
    nameBack: `Kalın B (${RUNES.ORKHON_AB.char})`,
    nameFront: `İnce B (${RUNES.ORKHON_AEB.char})`,
    reason: 'Eski Türkçede "v" sesi yoktur; yerine b sesi kullanıldı.'
  },
  f: {
    latin: 'F',
    runeBack: RUNES.ORKHON_EP.char,
    runeFront: RUNES.ORKHON_EP.char,
    nameBack: `Ep Damgası (${RUNES.ORKHON_EP.char})`,
    nameFront: `Ep Damgası (${RUNES.ORKHON_EP.char})`,
    reason: 'Eski Türkçede "f" sesi yoktur; en yakın p/b sesi kullanıldı.'
  },
  j: {
    latin: 'J',
    runeBack: RUNES.ORKHON_ASH.char,
    runeFront: RUNES.ORKHON_ASH.char,
    nameBack: `Eş Damgası (${RUNES.ORKHON_ASH.char})`,
    nameFront: `Eş Damgası (${RUNES.ORKHON_ASH.char})`,
    reason: 'Eski Türkçede "j" sesi yoktur; en yakın ş/z sesi kullanıldı.'
  },
  c: {
    latin: 'C',
    runeBack: RUNES.ORKHON_EC.char,
    runeFront: RUNES.ORKHON_EC.char,
    nameBack: `Eç Damgası (${RUNES.ORKHON_EC.char})`,
    nameFront: `Eç Damgası (${RUNES.ORKHON_EC.char})`,
    reason: 'Eski Türkçede "c" sesi yoktur; ç sesi kullanıldı.'
  }
}

const VOWEL_RULES: Record<
  string,
  { rune: string; runeName: string; ruleTitle: string; explanation: string; harmonyType: 'back' | 'front' }
> = {
  a: {
    rune: RUNES.ORKHON_A.char,
    runeName: `A / E Damgası (${RUNES.ORKHON_A.char})`,
    ruleTitle: 'Kalın Düz Ünlü',
    explanation: "Göktürkçede 'a' ve 'e' sesleri aynı damgayla gösterilir; kelimedeki ünsüz damgalarının kalınlığına göre okunur.",
    harmonyType: 'back'
  },
  e: {
    rune: RUNES.ORKHON_A.char,
    runeName: `A / E Damgası (${RUNES.ORKHON_A.char})`,
    ruleTitle: 'İnce Düz Ünlü',
    explanation: "Göktürkçede 'a' ve 'e' sesleri aynı damgayla gösterilir; kelimedeki ünsüz damgalarının kalınlığına göre okunur.",
    harmonyType: 'front'
  },
  ı: {
    rune: RUNES.ORKHON_I.char,
    runeName: `I / İ Damgası (${RUNES.ORKHON_I.char})`,
    ruleTitle: 'Kalın Dar Ünlü',
    explanation: "Göktürkçede 'ı' ve 'i' sesleri ortak damgayla yazılır.",
    harmonyType: 'back'
  },
  i: {
    rune: RUNES.ORKHON_I.char,
    runeName: `I / İ Damgası (${RUNES.ORKHON_I.char})`,
    ruleTitle: 'İnce Dar Ünlü',
    explanation: "Göktürkçede 'ı' ve 'i' sesleri ortak damgayla yazılır.",
    harmonyType: 'front'
  },
  o: {
    rune: RUNES.ORKHON_O.char,
    runeName: `O / U Damgası (${RUNES.ORKHON_O.char})`,
    ruleTitle: 'Kalın Yuvarlak Ünlü',
    explanation: "'O' ve 'u' ünlüleri tek bir yuvarlak ünlü damgasıyla karşılanır.",
    harmonyType: 'back'
  },
  u: {
    rune: RUNES.ORKHON_O.char,
    runeName: `O / U Damgası (${RUNES.ORKHON_O.char})`,
    ruleTitle: 'Kalın Yuvarlak Ünlü',
    explanation: "'O' ve 'u' ünlüleri tek bir yuvarlak ünlü damgasıyla karşılanır.",
    harmonyType: 'back'
  },
  ö: {
    rune: RUNES.ORKHON_OE.char,
    runeName: `Ö / Ü Damgası (${RUNES.ORKHON_OE.char})`,
    ruleTitle: 'İnce Yuvarlak Ünlü',
    explanation: "'Ö' ve 'ü' ünlüleri Göktürkçede ince yuvarlak damgasıyla yazılır.",
    harmonyType: 'front'
  },
  ü: {
    rune: RUNES.ORKHON_OE.char,
    runeName: `Ö / Ü Damgası (${RUNES.ORKHON_OE.char})`,
    ruleTitle: 'İnce Yuvarlak Ünlü',
    explanation: "'Ö' ve 'ü' ünlüleri Göktürkçede ince yuvarlak damgasıyla yazılır.",
    harmonyType: 'front'
  }
}

/**
 * Tek bir Türkçe kelimeyi fonetik kurallara göre Göktürk damgalarına ve şeffaf çözümleme adımlarına dönüştürür.
 */
export function transliterateWord(rawWord: string, mode: ConversionMode = 'student'): TransliteratedWord {
  const norm = normalizeTurkish(rawWord)
  const wordHarmony = detectWordHarmony(norm)
  const items: RuneAnalysisItem[] = []
  const approximations: ApproximationNotice[] = []
  let gokturkWord = ''
  let i = 0

  while (i < norm.length) {
    const char = norm[i]
    const nextChar = norm[i + 1] || ''
    const twoChars = char + nextChar
    const currentHarmony = getPositionHarmony(norm, i, wordHarmony)
    const isBack = currentHarmony === 'back'

    // 1. Genizsi N (ng / ŋ) her iki modda da ortaktır
    if (twoChars === 'ng' || char === 'ŋ') {
      const rune = RUNES.ORKHON_ENG.char
      gokturkWord += rune
      items.push({
        latin: char === 'ŋ' ? 'ŋ' : 'ng',
        rune,
        runeName: 'Genizsi N (Eñ Damgası)',
        ruleTitle: 'Bileşik Ses Kuralı',
        explanation: 'Eski Türkçeye özgü nazal n (sağır kef / eñ) sesi tek bir damgayla yazılır.',
        harmonyType: 'compound'
      })
      i += char === 'ŋ' ? 1 : 2
      continue
    }

    // 2. Orhun Usulü birleşik damgalar (lt, nt, nç, ny)
    if (mode === 'orkhon' && COMPOUND_RULES[twoChars]) {
      const comp = COMPOUND_RULES[twoChars]
      gokturkWord += comp.rune
      items.push({
        latin: twoChars,
        rune: comp.rune,
        runeName: comp.runeName,
        ruleTitle: 'Orhun Yazıt Kuralı',
        explanation: comp.explanation,
        harmonyType: 'compound'
      })
      i += 2
      continue
    }

    // 3. Ünlüler (Orhun usulünde orta hece a/e yazılmaz)
    if (VOWEL_RULES[char]) {
      if ((char === 'a' || char === 'e') && mode === 'orkhon' && i > 0 && i < norm.length - 1) {
        i++
        continue
      }
      const vRule = VOWEL_RULES[char]
      gokturkWord += vRule.rune
      items.push({
        latin: char.toUpperCase(),
        rune: vRule.rune,
        runeName: vRule.runeName,
        ruleTitle: vRule.ruleTitle,
        explanation: vRule.explanation,
        harmonyType: vRule.harmonyType
      })
      i++
      continue
    }

    // 4. Özel K/Q (ö/ü çevresinde 𐰜 kullanılır)
    if (char === 'k' || char === 'q') {
      const hasOe = !isBack && (norm.includes('ö') || norm.includes('ü'))
      const rune = isBack ? RUNES.ORKHON_AQ.char : hasOe ? RUNES.ORKHON_OEK.char : RUNES.ORKHON_AEK.char
      gokturkWord += rune
      items.push({
        latin: 'K',
        rune,
        runeName: isBack
          ? `Kalın Aq/Qaf (${RUNES.ORKHON_AQ.char})`
          : hasOe
          ? `İnce Ök/Ük (${RUNES.ORKHON_OEK.char})`
          : `İnce Ek/Kef (${RUNES.ORKHON_AEK.char})`,
        ruleTitle: isBack ? 'Kalın K (Qaf)' : hasOe ? 'İnce K (Ö/Ü Yanı)' : 'İnce K (Kef)',
        explanation: isBack
          ? 'Hece kalın olduğu için gırtlaksı kalın Q (𐰴) damgası seçildi.'
          : hasOe
          ? 'Kelimede ö/ü yuvarlak ince ünlüsü bulunduğu için 𐰜 damgası seçildi.'
          : 'Hece ince olduğu için damaksı ince K (𐰚) damgası seçildi.',
        harmonyType: isBack ? 'back' : 'front'
      })
      i++
      continue
    }

    // 5. Kalın / İnce çifti olan ünsüzler
    if (DUAL_CONSONANTS[char]) {
      const rule = DUAL_CONSONANTS[char]
      const rune = isBack ? rule.backRune : rule.frontRune
      gokturkWord += rune
      items.push({
        latin: rule.latin,
        rune,
        runeName: isBack ? rule.backName : rule.frontName,
        ruleTitle: isBack ? 'Kalın Ünlü Uyumu' : 'İnce Ünlü Uyumu',
        explanation: `Hece ${isBack ? 'kalın (a, ı, o, u)' : 'ince (e, i, ö, ü)'} olduğu için ${isBack ? rule.backName : rule.frontName} damgası seçildi.`,
        harmonyType: isBack ? 'back' : 'front'
      })
      i++
      continue
    }

    // 6. Tek damgalı nötr ünsüzler
    if (NEUTRAL_CONSONANTS[char]) {
      const rule = NEUTRAL_CONSONANTS[char]
      gokturkWord += rule.rune
      items.push({
        latin: rule.latin,
        rune: rule.rune,
        runeName: rule.runeName,
        ruleTitle: 'Nötr Ünsüz',
        explanation: rule.explanation,
        harmonyType: 'neutral'
      })
      i++
      continue
    }

    // 7. Yaklaşık ses eşlemeleri (h, v, f, j, c)
    if (APPROXIMATIONS[char]) {
      const approx = APPROXIMATIONS[char]
      const rune = isBack ? approx.runeBack : approx.runeFront
      gokturkWord += rune
      items.push({
        latin: approx.latin,
        rune,
        runeName: isBack ? approx.nameBack : approx.nameFront,
        ruleTitle: 'Yaklaşık Ses Eşlemesi',
        explanation: approx.reason,
        harmonyType: 'approximated'
      })
      approximations.push({
        latinChar: char,
        mappedRune: rune,
        reason: approx.reason
      })
      i++
      continue
    }

    // 8. Rakam veya noktalama
    gokturkWord += char
    items.push({
      latin: char,
      rune: char,
      runeName: 'İşaretsiz',
      ruleTitle: 'Doğrudan Aktarım',
      explanation: 'Göktürk alfabesinde karşılığı olmayan rakam veya noktalama işareti.',
      harmonyType: 'neutral'
    })
    i++
  }

  return {
    word: rawWord,
    gokturkWord,
    harmony: wordHarmony,
    items,
    approximations
  }
}
