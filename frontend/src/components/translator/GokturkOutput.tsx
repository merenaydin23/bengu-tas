/**
 * ============================================================================
 * Bengü Taş — Göktürkçe (Orhun) Çıktı ve Dışa Aktarım Kartı (UI Component)
 * ----------------------------------------------------------------------------
 * Görevi: Tanınan Türkçe metnin Göktürk damga karşılığını NotoSansOldTurkic
 * fontuyla görüntüler; kopyalama, yazıt PNG kartı indirme ve paylaşım sunar.
 * ============================================================================
 */

import React, { useState } from 'react'
import { Copy, Check, Download, Share2, ArrowRightLeft } from 'lucide-react'
import { ConversionResult, ConversionMode, WritingDirection, SeparatorStyle } from '../../domain/gokturk/convert'
import { copyToClipboard, shareOrCopy } from '../../infrastructure/export/share'
import { downloadStelePng } from '../../infrastructure/export/png'
import { SegmentedControl } from '../common/SegmentedControl'
import confetti from 'canvas-confetti'

export interface GokturkOutputProps {
  conversion: ConversionResult
  latinText: string
  mode: ConversionMode
  direction: WritingDirection
  separator: SeparatorStyle
  onModeChange: (mode: ConversionMode) => void
  onDirectionChange: (dir: WritingDirection) => void
  onSeparatorChange: (sep: SeparatorStyle) => void
}

export const GokturkOutput: React.FC<GokturkOutputProps> = ({
  conversion,
  latinText,
  mode,
  direction,
  onModeChange,
  onDirectionChange
}) => {
  const [copied, setCopied] = useState(false)
  const [isExporting, setIsExporting] = useState(false)

  // Kopyalama
  const handleCopy = async () => {
    if (!conversion.gokturkText) return
    const success = await copyToClipboard(conversion.gokturkText)
    if (success) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  // PNG İndirme
  const handleDownload = async () => {
    if (!conversion.gokturkText) return
    setIsExporting(true)
    try {
      await downloadStelePng({
        gokturkText: conversion.gokturkText,
        latinText,
        direction,
        authorNote: 'Bengü Taş'
      })
      confetti({
        particleCount: 35,
        spread: 60,
        origin: { y: 0.8 },
        colors: ['#D4A017', '#4A90C2', '#9E1B1B']
      })
    } catch (err) {
      console.error('İndirme hatası:', err)
    } finally {
      setIsExporting(false)
    }
  }

  // Paylaşma
  const handleShare = async () => {
    if (!conversion.gokturkText) return
    await shareOrCopy({
      gokturkText: conversion.gokturkText,
      latinText,
      direction
    })
  }

  return (
    <div className="w-full space-y-4">
      
      {/* Zarif Seçenek Çubuğu */}
      <div className="flex items-center justify-between px-2 text-xs">
        <SegmentedControl
          value={mode}
          onChange={onModeChange}
          options={[
            { value: 'student', label: 'Öğrenci Modu' },
            { value: 'orkhon', label: 'Orhun Usulü' }
          ]}
          buttonClassName="py-1.5"
        />

        <button
          onClick={() => onDirectionChange(direction === 'rtl' ? 'ltr' : 'rtl')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-navy/80 hover:bg-sky-deep border border-gold/20 text-stone-sand font-medium transition-colors"
          title="Yazım Yönünü Değiştir"
        >
          <ArrowRightLeft className="w-3.5 h-3.5 text-gold" />
          <span>{direction === 'rtl' ? 'Sağdan Sola' : 'Soldan Sağa'}</span>
        </button>
      </div>

      {/* Ana Göktürk Taş Yazıt Kartı (Odak Noktası) */}
      <div className="relative stone-texture rounded-2xl sm:rounded-3xl p-5 sm:p-10 border border-sky-light/35 shadow-lg overflow-hidden min-h-[200px] sm:min-h-[230px] flex flex-col justify-between group">
        
        {/* Yazıt Köşe Çerçevesi */}
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 w-3.5 h-3.5 border-t-2 border-l-2 border-gold/45 pointer-events-none" />
        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 w-3.5 h-3.5 border-t-2 border-r-2 border-gold/45 pointer-events-none" />
        <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 w-3.5 h-3.5 border-b-2 border-l-2 border-gold/45 pointer-events-none" />
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 w-3.5 h-3.5 border-b-2 border-r-2 border-gold/45 pointer-events-none" />

        {/* Göktürk Metin */}
        <div className="my-auto py-4 sm:py-6">
          {conversion.gokturkText ? (
            <div
              dir={direction}
              aria-label={`Göktürkçe çeviri: ${latinText}`}
              className="font-gokturk text-3xl sm:text-5xl lg:text-6xl text-gold-light leading-relaxed tracking-wider select-all break-words animate-stone-reveal text-center"
              style={{
                fontFamily: '"Noto Sans Old Turkic", monospace'
              }}
            >
              {conversion.gokturkText}
            </div>
          ) : (
            <div className="text-center py-6 text-stone-medium/70 text-xs sm:text-sm font-medium">
              Kameraya yazını göster veya yukarıya yaz; Orhun harfleri burada belirecek...
            </div>
          )}
        </div>

        {/* Eylem Butonları (Mobilde 3 eşit sütun, masaüstünde esnek) */}
        {conversion.gokturkText && (
          <div className="pt-4 border-t border-gold/20 grid grid-cols-3 sm:flex sm:flex-wrap items-center justify-center gap-2 sm:gap-3 w-full">
            <button
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 rounded-xl bg-sky-navy hover:bg-sky-deep border border-sky-light/30 text-stone-sand text-xs sm:text-sm font-semibold transition-all active:scale-95 shadow-sm min-h-[44px]"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4 text-gold" />}
              <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
            </button>

            <button
              onClick={handleDownload}
              disabled={isExporting}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 rounded-xl bg-sky-navy hover:bg-sky-deep border border-sky-light/30 text-stone-sand text-xs sm:text-sm font-semibold transition-all active:scale-95 shadow-sm min-h-[44px]"
            >
              <Download className="w-4 h-4 text-gold" />
              <span>{isExporting ? 'Hazırlanıyor' : 'İndir'}</span>
            </button>

            <button
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-light to-gold hover:opacity-95 text-white text-xs sm:text-sm font-bold shadow-md shadow-gold/20 transition-all active:scale-95 min-h-[44px]"
            >
              <Share2 className="w-4 h-4" />
              <span>Paylaş</span>
            </button>
          </div>
        )}

      </div>

    </div>
  )
}
