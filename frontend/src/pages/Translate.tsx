/**
 * ============================================================================
 * Bengü Taş — Ana Kamera OCR & Göktürkçe Çeviri Sayfası (Page Component)
 * ----------------------------------------------------------------------------
 * Görevi: CameraCapture, OcrPanel, GokturkOutput ve TransparencyPanel
 * bileşenlerini tek akışta birleştirerek canlı el yazısı okuma ve anlık Orhun
 * alfabesine çeviri deneyimini yönetir.
 * ============================================================================
 */

import React, { useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CameraCapture } from '../components/camera/CameraCapture'
import { OcrPanel } from '../components/translator/OcrPanel'
import { GokturkOutput } from '../components/translator/GokturkOutput'
import { TransparencyPanel } from '../components/translator/TransparencyPanel'
import { OcrProgressUpdate, OcrResult } from '../domain/ocr/types'
import { recognizeHandwriting } from '../application/ocr/recognize-handwriting'
import { convertToGokturk, ConversionMode, WritingDirection, SeparatorStyle } from '../domain/gokturk/convert'
import { SegmentedControl } from '../components/common/SegmentedControl'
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
  const [engineUsedName, setEngineUsedName] = useState<string>('BengüCRNN AI (Sıfırdan Eğitim — My Model)')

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
  const handleCapture = useCallback(async (canvas: HTMLCanvasElement, previewDataUrl?: string, isPreCropped?: boolean) => {
    const startTime = performance.now()
    setIsProcessing(true)
    setOcrResult(null)
    setCapturedImage(previewDataUrl || canvas.toDataURL('image/jpeg', 0.9))

    setOcrProgress({
      status: 'processing',
      progress: 15,
      message: 'Çerçeve görüntüsü hazırlanıyor...'
    })

    try {
      const outcome = await recognizeHandwriting(canvas, engineType, setOcrProgress, { isPreCropped })
      const duration = Math.round(performance.now() - startTime)
      setProcessingTimeMs(duration)
      setEngineUsedName(outcome.engineName)

      if (!outcome.hasInk && !outcome.text) {
        setInputText('')
        setOcrResult(null)
        setOcrProgress({
          status: 'done',
          progress: 100,
          message: 'Sarı çerçeve içinde belirgin bir yazı tespit edilemedi. Kâğıdı çerçevenin içine netçe ortalayınız.'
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
        setInputText('')
        setOcrResult(null)
        setOcrProgress({
          status: 'done',
          progress: 100,
          message: 'Okunabilir bir el yazısı tespit edilemedi. Yazıyı sarı çerçevenin içine ortalayıp tekrar deneyiniz.'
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
        <SegmentedControl
          value={activeTab}
          onChange={setActiveTab}
          className="rounded-2xl justify-center"
          buttonClassName="flex-1 sm:flex-none px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm min-h-[44px]"
          options={[
            { value: 'camera', label: 'Kamera', icon: <Camera className="w-4 h-4" /> },
            { value: 'text', label: 'Yazarak Dene', icon: <Keyboard className="w-4 h-4" /> }
          ]}
        />

        {/* Minimalist Model Seçici */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-sky-navy/90 border border-sky-light/25 text-xs justify-center shadow-sm">
          <SegmentedControl
            value={engineType}
            onChange={setEngineType}
            className="border-0 bg-transparent p-0 shadow-none"
            buttonClassName="flex-1 sm:flex-none min-h-[40px]"
            options={[
              { value: 'tesseract', label: 'Tesseract (Sözlük)', icon: <Cpu className="w-3.5 h-3.5" /> },
              { value: 'bengunet', label: 'BengüCRNN AI', icon: <Sparkles className="w-3.5 h-3.5" /> }
            ]}
          />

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
