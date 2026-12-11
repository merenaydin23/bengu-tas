import React, { useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CameraCapture } from '../components/camera/CameraCapture'
import { OcrPanel } from '../components/translator/OcrPanel'
import { GokturkOutput } from '../components/translator/GokturkOutput'
import { TransparencyPanel } from '../components/translator/TransparencyPanel'
import { OcrProgressUpdate, OcrResult } from '../lib/ocr/tesseract-client'
import { recognizeHandwriting } from '../lib/ocr/recognize-handwriting'
import { convertToGokturk, ConversionMode, WritingDirection, SeparatorStyle } from '../lib/gokturk/convert'
import { Camera, Keyboard, Sparkles, Cpu } from 'lucide-react'

export const Translate: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'camera' | 'text'>('camera')
  const [engineType, setEngineType] = useState<'bengunet' | 'tesseract'>('bengunet')
  const [inputText, setInputText] = useState('')
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null)
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [processingTimeMs, setProcessingTimeMs] = useState<number | undefined>(undefined)
  const [engineUsedName, setEngineUsedName] = useState<string>('BengüCRNN AI (Transfer Learning)')

  // Çeviri Ayarları
  const [mode, setMode] = useState<ConversionMode>('student')
  const [direction, setDirection] = useState<WritingDirection>('rtl')
  const [separator, setSeparator] = useState<SeparatorStyle>('two_dot')

  // Canlı Göktürk Çevirisi
  const conversion = convertToGokturk(inputText, {
    mode,
    direction,
    separator
  })

  // Kameradan / Dosyadan Görüntü Alındığında
  const handleCapture = useCallback(async (canvas: HTMLCanvasElement, previewDataUrl?: string) => {
    const startTime = performance.now()
    setIsProcessing(true)
    setCapturedImage(previewDataUrl || canvas.toDataURL('image/jpeg', 0.85))

    setOcrProgress({
      status: 'processing',
      progress: 20,
      message: 'Görüntü taranıyor ve optimize ediliyor...'
    })

    try {
      const outcome = await recognizeHandwriting(canvas, engineType, setOcrProgress)
      const duration = Math.round(performance.now() - startTime)
      setProcessingTimeMs(duration)
      setEngineUsedName(outcome.engineName)

      if (!outcome.hasInk && !outcome.text) {
        setOcrProgress({
          status: 'done',
          progress: 100,
          message: 'Kâğıt üzerinde belirgin bir yazı tespit edilemedi. Lütfen kâğıdı yaklaştırınız.'
        })
        return
      }

      if (outcome.text) {
        setInputText(outcome.text)
        setOcrResult(outcome.ocrResult)
        setOcrProgress({
          status: 'done',
          progress: 100,
          message: 'Yazı başarıyla okundu!'
        })
      } else {
        setOcrProgress({
          status: 'done',
          progress: 100,
          message: 'Yazı okunamadı. Lütfen kâğıdı yaklaştır ve büyük harflerle tekrar dene.'
        })
      }
    } catch (err) {
      console.error('OCR Hatası:', err)
      setOcrProgress({
        status: 'error',
        progress: 0,
        message: 'Kamera görüntüsü işlenemedi. Lütfen kâğıdı iyi aydınlatılmış bir yerde tutunuz.'
      })
    } finally {
      setIsProcessing(false)
    }
  }, [engineType])

  const handleReset = () => {
    setInputText('')
    setOcrResult(null)
    setOcrProgress(null)
    setCapturedImage(null)
    setProcessingTimeMs(undefined)
  }

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-4 sm:space-y-6 animate-fade-in">

      {/* Sade & Şık Üst Çubuk (Mobilde ve Masaüstünde Mükemmel Uyum) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Giriş Sekmeleri */}
        <div className="inline-flex p-1 rounded-2xl bg-sky-navy/90 border border-gold/30 shadow-md justify-center">
          <button
            onClick={() => setActiveTab('camera')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all min-h-[44px] ${activeTab === 'camera'
                ? 'bg-gold text-white shadow-sm font-bold'
                : 'text-stone-medium hover:text-stone-sand'
              }`}
          >
            <Camera className="w-4 h-4" />
            <span>Kamera</span>
          </button>

          <button
            onClick={() => setActiveTab('text')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all min-h-[44px] ${activeTab === 'text'
                ? 'bg-gold text-white shadow-sm font-bold'
                : 'text-stone-medium hover:text-stone-sand'
              }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Yazarak Dene</span>
          </button>
        </div>

        {/* Minimalist Model Seçici */}
        <div className="inline-flex items-center p-1 rounded-xl bg-sky-navy/70 border border-gold/25 text-xs justify-center">
          <button
            onClick={() => setEngineType('tesseract')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg transition-all min-h-[40px] ${engineType === 'tesseract'
                ? 'bg-gold/25 text-gold font-bold border border-gold/50 shadow-sm'
                : 'text-stone-medium hover:text-stone-sand'
              }`}
          >
            <Cpu className="w-3.5 h-3.5 text-gold" />
            <span>Tesseract (Sözlük)</span>
          </button>

          <button
            onClick={() => setEngineType('bengunet')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg transition-all min-h-[40px] ${engineType === 'bengunet'
                ? 'bg-gold/25 text-gold font-bold border border-gold/50 shadow-sm'
                : 'text-stone-medium hover:text-stone-sand'
              }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-gold" />
            <span>BengüCRNN AI</span>
          </button>

          <Link
            to="/model"
            className="hidden sm:inline-flex items-center gap-1 ml-1 px-2.5 py-2 rounded-lg text-[11px] font-semibold text-sky-light hover:text-gold hover:bg-sky-deep/70 transition-colors"
            title="Eğitim grafikleri ve veri seti veritabanını incele"
          >
            <span>Model & DB</span>
          </Link>
        </div>
      </div>

      {/* 3 Aşamalı Akış Kartları */}
      <div className="space-y-6">

        {/* 1. AŞAMA: KAMERA / YAZI GİRİŞİ */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-gold text-white dark:text-sky-dark text-xs font-black flex items-center justify-center shadow-sm">
                1
              </span>
              <h2 className="text-xs sm:text-sm font-bold text-stone-sand uppercase tracking-wider">
                {activeTab === 'camera' ? 'Kamera ile El Yazını Çek' : 'Türkçe Metni Yaz'}
              </h2>
            </div>
            {isProcessing && (
              <span className="text-xs text-gold font-medium animate-pulse flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>İşleniyor...</span>
              </span>
            )}
          </div>

          {activeTab === 'camera' && (
            <CameraCapture
              onCapture={handleCapture}
              disabled={isProcessing}
            />
          )}
        </section>

        {/* 2. AŞAMA: OKUNAN TÜRKÇE METİN (AÇIK & ŞEFFAF) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-gold/90 text-white dark:text-sky-dark text-xs font-black flex items-center justify-center shadow-sm">
                2
              </span>
              <h2 className="text-xs sm:text-sm font-bold text-stone-sand uppercase tracking-wider">
                Okunan Metin (1. Olarak Çıkarılan Yazı)
              </h2>
            </div>
            {ocrResult && (
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 font-semibold">
                %{ocrResult.confidence} Doğruluk
              </span>
            )}
          </div>

          <OcrPanel
            inputText={inputText}
            onTextChange={setInputText}
            ocrProgress={ocrProgress}
            ocrResult={ocrResult}
            isProcessing={isProcessing}
            onReset={handleReset}
          />
        </section>

        {/* 3. AŞAMA: GÖKTÜRKÇE ANIT YAZITI */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-gradient-to-br from-gold to-gold-light text-white dark:text-sky-dark text-xs font-black flex items-center justify-center shadow-sm">
                3
              </span>
              <h2 className="text-xs sm:text-sm font-bold text-stone-sand uppercase tracking-wider">
                Göktürkçe (Orhun) Bengü Taş Yazıtı
              </h2>
            </div>
          </div>

          <GokturkOutput
            conversion={conversion}
            latinText={inputText}
            mode={mode}
            direction={direction}
            separator={separator}
            onModeChange={setMode}
            onDirectionChange={setDirection}
            onSeparatorChange={setSeparator}
          />
        </section>

        {/* 4. AŞAMA: ŞEFFAF HARF HARF SES KURALLARI */}
        <section className="pt-2">
          <TransparencyPanel
            inputText={inputText}
            mode={mode}
            ocrResult={ocrResult}
            capturedImage={capturedImage}
            engineName={engineUsedName}
            processingTimeMs={processingTimeMs}
          />
        </section>

      </div>

    </div>
  )
}
