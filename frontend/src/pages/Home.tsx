/**
 * ============================================================================
 * Bengü Taş — Karşılama ve Hızlı Önizleme Ana Sayfası (Page Component)
 * ----------------------------------------------------------------------------
 * Görevi: Canlı metin -> Göktürkçe önizleme kutusunu, sistemin 4 temel aşamasını
 * ve kamera çevirisi ile Model Lab sayfalarına hızlı geçişleri sunar.
 * ============================================================================
 */

import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ArrowRight, PenTool, Cpu, ScrollText, ShieldCheck, Brain, Sparkles } from 'lucide-react'
import { StoneCard } from '../components/common/StoneCard'
import { convertToGokturk } from '../domain/gokturk/convert'

export const Home: React.FC = () => {
  const [sampleWord, setSampleWord] = useState('Türk')
  const convertedSample = convertToGokturk(sampleWord)

  const quickSamples = ['Türk', 'Tengri', 'Bilge Kağan', 'Bengü Taş', 'Ötüken']

  const workflowSteps = [
    {
      num: '01',
      title: 'Kâğıda Yaz',
      desc: 'Beyaz veya çizgili kâğıda koyu kalemle el yazısı ya da büyük harflerle Türkçe kelime yaz.',
      icon: PenTool
    },
    {
      num: '02',
      title: 'BengüCRNN ile Oku',
      desc: 'Tarayıcı içi WebAssembly ONNX modeli gölge ve eğimi düzeltip Türkçe yazıyı çözer.',
      icon: Cpu
    },
    {
      num: '03',
      title: 'Orhun Alfabesine Çevir',
      desc: 'Kalınlık-incelik ünlü uyumuyla Göktürk damgalarına dönüşen yazıyı taş kart olarak indir.',
      icon: ScrollText
    }
  ]

  const metrics = [
    { label: 'Eğitim Veritabanı', value: '35.939', sub: 'Etiketli el yazısı görseli' },
    { label: 'Türkçe Karakter CER', value: '%3.20', sub: 'Sıfırdan eğitim · %96.8 doğruluk' },
    { label: 'Tarayıcı Çıkarımı', value: 'ONNX', sub: '%100 cihaz içi · 14.4 MB' },
    { label: 'Gizlilik Garantisi', value: '0 Sunucu', sub: 'Veri cihaz dışına çıkmaz' }
  ]

  return (
    <div className="space-y-16 sm:space-y-24 py-8 sm:py-14">
      {/* Hero */}
      <section className="relative px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto text-center space-y-7">
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-[520px] h-[280px] bg-sky-light/15 rounded-full blur-3xl pointer-events-none" />

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-navy/90 border border-sky-light/30 text-gold-light text-xs font-semibold shadow-sm">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-light" />
          <span>İstemci Taraflı Derin Öğrenme · Sıfırdan Eğitilmiş BengüCRNN</span>
        </div>

        <div className="space-y-4 relative">
          <h1 className="font-serif text-4xl sm:text-6xl font-extrabold text-stone-sand tracking-tight leading-[1.12]">
            Elinle yaz,{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-light via-gold to-gold-dark">
              atalarının yazısıyla
            </span>{' '}
            oku.
          </h1>
          <p className="text-stone-medium text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
            Kâğıda yazdığın Türkçe el yazısını kameranla göster; tarayıcı içinde çalışan{' '}
            <strong className="text-stone-sand font-semibold">BengüCRNN</strong> yapay zekâsı metni okuyup
            anında Göktürk (Orhun) alfabesine dönüştürsün.
          </p>
        </div>

        {/* Ana Eylem Butonları */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1 relative">
          <Link
            to="/cevir"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-gradient-to-r from-sky-light to-gold text-white font-bold text-base shadow-lg shadow-gold/25 hover:opacity-95 hover:-translate-y-0.5 transition-all active:scale-95 min-h-[52px]"
          >
            <Camera className="w-5 h-5" />
            <span>Kamerayı Aç & Çevir</span>
            <Sparkles className="w-4 h-4 opacity-90" />
          </Link>

          <Link
            to="/model"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-sky-navy/90 hover:bg-sky-deep/70 text-stone-sand border border-sky-light/30 font-semibold text-sm transition-all min-h-[52px] shadow-sm"
          >
            <Brain className="w-4 h-4 text-gold" />
            <span>Model & Veri Laboratuvarı</span>
          </Link>
        </div>

        {/* Canlı İnteraktif Önizleme Kartı */}
        <div className="pt-4 max-w-2xl mx-auto relative">
          <StoneCard variant="sky" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-light/15 pb-3">
              <span className="text-xs font-semibold text-stone-medium">
                Hızlı Canlı Dönüşüm Önizlemesi
              </span>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {quickSamples.map((word) => (
                  <button
                    key={word}
                    onClick={() => setSampleWord(word)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      sampleWord === word
                        ? 'bg-gold text-white shadow-sm'
                        : 'bg-sky-deep/60 text-stone-medium hover:text-stone-sand hover:bg-sky-deep'
                    }`}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 sm:p-5 rounded-xl bg-sky-deep/45 border border-sky-light/20 flex items-center justify-between gap-4">
              <span className="text-xl sm:text-2xl font-bold text-stone-sand">{sampleWord}</span>
              <ArrowRight className="w-5 h-5 text-gold shrink-0" />
              <span className="font-gokturk text-3xl sm:text-5xl text-gold-light rune-glow">
                {convertedSample.gokturkText}
              </span>
            </div>
          </StoneCard>
        </div>
      </section>

      {/* Mimari Özet Metrik Şeridi */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-2xl bg-sky-navy/90 border border-sky-light/20 p-4 sm:p-5 shadow-sm space-y-1"
            >
              <div className="text-[11px] font-semibold text-stone-medium uppercase tracking-wider">
                {m.label}
              </div>
              <div className="font-serif text-2xl sm:text-3xl font-extrabold text-gold-light">
                {m.value}
              </div>
              <div className="text-xs text-stone-medium">{m.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 3 Adım İş Akışı */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-6">
        <div className="text-center space-y-1.5">
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-stone-sand">
            Nasıl Çalışır?
          </h2>
          <p className="text-xs sm:text-sm text-stone-medium">
            Görüntü işleme, CRNN derin öğrenme ve Türk fonetik kuralları tek akışta
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {workflowSteps.map((st) => {
            const Icon = st.icon
            return (
              <StoneCard key={st.num} variant="sky" className="space-y-3 p-6 text-left">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-sky-deep border border-sky-light/30 flex items-center justify-center text-gold">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-sky-light/80">{st.num}</span>
                </div>
                <h3 className="font-serif text-lg font-bold text-stone-sand">{st.title}</h3>
                <p className="text-xs text-stone-medium leading-relaxed">{st.desc}</p>
              </StoneCard>
            )
          })}
        </div>
      </section>

      {/* Tarihteki Türk Devletleri Şeridi */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-4">
        <div className="flex items-center justify-between border-b border-sky-light/20 pb-3">
          <h2 className="font-serif text-lg sm:text-xl font-bold text-stone-sand">
            Tarihteki Türk Devletleri
          </h2>
          <Link to="/devletler" className="text-xs font-semibold text-gold hover:underline">
            Tüm Zaman Çizelgesi →
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { name: 'Asya Hun', period: 'MÖ 220' },
            { name: 'Göktürk', period: 'MS 552' },
            { name: 'Uygur', period: 'MS 744' },
            { name: 'Karahanlı', period: 'MS 840' },
            { name: 'Selçuklu', period: 'MS 1037' },
            { name: 'Osmanlı', period: 'MS 1299' }
          ].map((st) => (
            <Link
              key={st.name}
              to="/devletler"
              className="p-3.5 rounded-xl bg-sky-navy/90 border border-sky-light/20 hover:border-gold/50 hover:-translate-y-0.5 transition-all text-center space-y-1 shadow-sm"
            >
              <h4 className="font-serif text-xs font-bold text-stone-sand truncate">{st.name}</h4>
              <p className="text-[11px] font-mono text-gold">{st.period}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
