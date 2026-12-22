/**
 * ============================================================================
 * Bengü Taş — Bilgilendirme Kutusu Bileşeni (Ortak UI / DRY)
 * ----------------------------------------------------------------------------
 * Görevi: Uygulama genelindeki eğitsel notları, uyarıları ve akademik açıklamaları
 * tutarlı taş-yazıt temasında kullanıcıya göstermek için kullanılan ortak karttır.
 * ============================================================================
 */

import React from 'react'
import { Info } from 'lucide-react'

export interface InfoBannerProps {
  children: React.ReactNode
}

/**
 * Eğitsel ve bilgilendirici not kutusu (DRY).
 */
export const InfoBanner: React.FC<InfoBannerProps> = ({ children }) => {
  return (
    <div className="p-4 rounded-xl bg-sky-navy/85 border border-sky-light/25 flex items-start gap-3 text-xs text-stone-medium shadow-sm">
      <Info className="w-5 h-5 text-gold shrink-0 mt-0.5" />
      <div className="leading-relaxed">{children}</div>
    </div>
  )
}
