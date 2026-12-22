/**
 * ============================================================================
 * Bengü Taş — Üst Gezinme Menüsü ve Tema Anahtarı (Layout Component)
 * ----------------------------------------------------------------------------
 * Görevi: Masaüstü ve mobil uyumlu üst menüyü, aktif sayfa vurgusunu, karanlık/
 * aydınlık tema geçişini ve hızlı kamera çeviri düğmesini yönetir.
 * ============================================================================
 */

import React, { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Camera, BookOpen, Layers, History, Shield, Menu, X, Moon, Sun, Brain, ArrowUpRight } from 'lucide-react'
import { SunPattern } from '../motifs/TurkishMotifs'

export const Navbar: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const location = useLocation()

  useEffect(() => {
    const root = document.documentElement
    if (isDark) {
      root.classList.add('dark')
      root.classList.remove('light')
    } else {
      root.classList.add('light')
      root.classList.remove('dark')
    }
  }, [isDark])

  useEffect(() => {
    setIsOpen(false)
  }, [location])

  const navLinks = [
    { to: '/', label: 'Ana Sayfa', icon: SunPattern },
    { to: '/cevir', label: 'Çevirmen', icon: Camera, highlight: true },
    { to: '/model', label: 'Model & Veri', icon: Brain },
    { to: '/hakkinda', label: 'Göktürkçe', icon: BookOpen },
    { to: '/alfabe', label: 'Alfabe', icon: Layers },
    { to: '/devletler', label: 'Tarih', icon: History },
    { to: '/gizlilik', label: 'Gizlilik', icon: Shield }
  ]

  return (
    <nav className="sticky top-0 z-50 bg-sky-navy/85 backdrop-blur-xl border-b border-sky-light/20 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo ve Başlık */}
          <Link
            to="/"
            className="flex items-center gap-3 group focus:outline-none focus:ring-2 focus:ring-gold rounded-xl p-1"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-deep to-sky-ice flex items-center justify-center border border-sky-light/30 group-hover:scale-105 transition-transform shadow-sm">
              <span className="font-gokturk text-xl text-gold-light">𐱅𐰇𐰼𐰜</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif text-lg sm:text-xl font-bold tracking-wide text-stone-sand group-hover:text-gold transition-colors">
                  BENGÜ TAŞ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-deep text-gold-light border border-sky-light/25 font-semibold tracking-wide">
                  CRNN AI
                </span>
              </div>
              <p className="text-[11px] text-stone-medium hidden sm:block">
                Türkçe El Yazısı & Göktürkçe Çeviri Sistemi
              </p>
            </div>
          </Link>

          {/* Masaüstü Menü */}
          <div className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.to
              if (link.highlight) {
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    className={`mx-1.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold text-sm transition-all shadow-sm active:scale-95 ${
                      isActive
                        ? 'bg-gold text-white shadow-gold/25'
                        : 'bg-gradient-to-r from-sky-light to-gold text-white hover:opacity-95'
                    }`}
                  >
                    <Camera className="w-4 h-4" />
                    <span>Yazını Göster</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-85" />
                  </Link>
                )
              }
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-gold bg-sky-deep/80 font-semibold'
                      : 'text-stone-medium hover:text-stone-sand hover:bg-sky-deep/45'
                  }`}
                >
                  {link.label}
                </Link>
              )
            })}

            {/* Tema Butonu */}
            <button
              onClick={() => setIsDark(!isDark)}
              className="ml-2 p-2 rounded-xl bg-sky-deep/60 border border-sky-light/25 text-gold hover:bg-sky-deep transition-all focus:outline-none focus:ring-2 focus:ring-gold"
              aria-label={isDark ? 'Açık mavi temaya geç' : 'Koyu temaya geç'}
              title={isDark ? 'Açık mavi tema' : 'Koyu tema'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Mobil Menü Butonları */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              onClick={() => setIsDark(!isDark)}
              className="p-2 rounded-xl bg-sky-deep/60 border border-sky-light/25 text-gold"
              aria-label="Tema Değiştir"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="p-2 rounded-xl bg-sky-deep/60 border border-sky-light/25 text-stone-sand hover:text-gold focus:outline-none"
              aria-label={isOpen ? 'Menüyü Kapat' : 'Menüyü Aç'}
            >
              {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobil Açılır Menü */}
      {isOpen && (
        <div className="lg:hidden border-b border-sky-light/20 bg-sky-navy/95 backdrop-blur-xl px-4 pt-2 pb-5 space-y-1.5 animate-fade-in">
          {navLinks.map((link) => {
            const isActive = location.pathname === link.to
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors min-h-[44px] ${
                  isActive
                    ? 'bg-sky-deep text-gold font-semibold border border-sky-light/30'
                    : 'text-stone-sand hover:bg-sky-deep/50'
                }`}
              >
                <span>{link.label}</span>
                {link.highlight && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-gold text-white font-semibold">
                    Kamera
                  </span>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </nav>
  )
}
