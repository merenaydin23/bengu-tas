/**
 * ============================================================================
 * Bengü Taş — Çoklu Seçim Anahtarı Bileşeni (Ortak UI / DRY)
 * ----------------------------------------------------------------------------
 * Görevi: Çeviri modu, yazım yönü (sağdan sola / soldan sağa) ve ayraç stili
 * gibi ayarları tek tıkla değiştirmek için kullanılan erişilebilir seçicidir.
 * ============================================================================
 */

import React from 'react'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: React.ReactNode
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
  buttonClassName?: string
}

/**
 * Sekme, motor ve filtre seçimleri için tek merkezli parçalı buton grubu (DRY).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
  buttonClassName = ''
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`inline-flex items-center p-1 rounded-xl bg-sky-navy/90 border border-sky-light/25 text-xs shadow-sm ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-semibold transition-all ${
              isActive
                ? 'bg-gold text-white shadow-sm'
                : 'text-stone-medium hover:text-stone-sand'
            } ${buttonClassName}`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
