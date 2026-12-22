/**
 * ============================================================================
 * Bengü Taş — Orhun Yazıtı Temalı Kart Bileşeni (Ortak UI / DRY)
 * ----------------------------------------------------------------------------
 * Görevi: İçerik bloklarını altın, gök mavisi veya bordo vurgulu köşe motifleri
 * taşıyan taş yazıt görünümlü çerçeve içinde sunar.
 * ============================================================================
 */

import React from 'react'

export interface StoneCardProps {
  children: React.ReactNode
  className?: string
  variant?: 'gold' | 'crimson' | 'sky' | 'default'
  withCorners?: boolean
}

export const StoneCard: React.FC<StoneCardProps> = ({
  children,
  className = '',
  variant = 'default',
  withCorners = false
}) => {
  const borderStyles = {
    gold: 'border-gold/30 hover:border-gold/55 shadow-sm shadow-gold/10',
    crimson: 'border-crimson/25 hover:border-crimson/45 shadow-sm',
    sky: 'border-sky-light/25 hover:border-sky-light/50 shadow-sm shadow-sky-light/10',
    default: 'border-sky-light/20 hover:border-sky-light/40'
  }[variant]

  return (
    <div
      className={`relative stone-texture rounded-2xl p-5 md:p-6 border transition-all duration-200 ${borderStyles} ${className}`}
    >
      {withCorners && (
        <>
          <div className="absolute top-2.5 left-2.5 w-3 h-3 border-t-2 border-l-2 border-gold/40 pointer-events-none" />
          <div className="absolute top-2.5 right-2.5 w-3 h-3 border-t-2 border-r-2 border-gold/40 pointer-events-none" />
          <div className="absolute bottom-2.5 left-2.5 w-3 h-3 border-b-2 border-l-2 border-gold/40 pointer-events-none" />
          <div className="absolute bottom-2.5 right-2.5 w-3 h-3 border-b-2 border-r-2 border-gold/40 pointer-events-none" />
        </>
      )}
      {children}
    </div>
  )
}
