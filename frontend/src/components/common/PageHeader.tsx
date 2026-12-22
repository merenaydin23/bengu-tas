/**
 * ============================================================================
 * Bengü Taş — Standart Sayfa Başlığı Bileşeni (Ortak UI / DRY)
 * ----------------------------------------------------------------------------
 * Görevi: Tüm iç sayfalarda rozet (badge), ana başlık ve alt açıklama bloğunu
 * tek tip tipografi ve hizalama ile oluşturan yeniden kullanılabilir başlıktır.
 * ============================================================================
 */

import React from 'react'
import { LucideIcon } from 'lucide-react'

export interface PageHeaderProps {
  badgeIcon: LucideIcon
  badgeText: string
  title: string
  subtitle: string
  badgeClassName?: string
}

/**
 * Tüm alt sayfalarda ortak kullanılan merkezi sayfa başlığı bileşeni (DRY).
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  badgeIcon: Icon,
  badgeText,
  title,
  subtitle,
  badgeClassName = 'bg-sky-navy border-sky-light/30 text-gold'
}) => {
  return (
    <div className="text-center space-y-3">
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold shadow-sm ${badgeClassName}`}
      >
        <Icon className="w-4 h-4" />
        <span>{badgeText}</span>
      </div>
      <h1 className="font-serif text-3xl sm:text-5xl font-extrabold text-stone-sand">
        {title}
      </h1>
      <p className="text-stone-medium text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
        {subtitle}
      </p>
    </div>
  )
}
