/**
 * ============================================================================
 * Bengü Taş — Tarihteki 16 Büyük Türk Devleti Sayfası (Page Component)
 * ----------------------------------------------------------------------------
 * Görevi: Türk tarihindeki devletlerin kronolojisini, coğrafyasını ve kültürel
 * mirasını eğitsel kartlar hâlinde sunar.
 * ============================================================================
 */

import React from 'react'
import statesData from '../content/states.json'
import { StoneCard } from '../components/common/StoneCard'
import { PageHeader } from '../components/common/PageHeader'
import { InfoBanner } from '../components/common/InfoBanner'
import { History, MapPin, Calendar, Landmark } from 'lucide-react'

export const States: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12 animate-fade-in">
      
      <PageHeader
        badgeIcon={History}
        badgeText="Tarihin Derinliklerinden Bugüne"
        title="Tarihteki Türk Devletleri"
        subtitle="Asya bozkırlarından üç kıtaya uzanan medeniyetler ve kurulan büyük teşkilatlar."
      />

      <InfoBanner>
        Tarih boyunca kurulan devletlerin kesin başlangıç ve bitiş tarihleri hakkında farklı kaynaklarda farklı görüşler yer alabildiğinden tarihler <strong>«yaklaşık»</strong> olarak verilmiştir. Bu liste eğitim amaçlı hazırlanmış olup <code className="text-gold font-mono">src/content/states.json</code> dosyası üzerinden kolayca düzenlenebilir.
      </InfoBanner>

      {/* Zaman Çizgisi (Timeline) */}
      <div className="relative border-l-2 border-gold/30 ml-4 sm:ml-8 pl-6 sm:pl-10 space-y-8">
        {statesData.map((st) => (
          <div key={st.id} className="relative group">
            
            {/* Zaman Çizgisi Noktası */}
            <div className="absolute -left-[35px] sm:-left-[51px] top-1.5 w-6 h-6 rounded-full bg-sky-dark border-2 border-gold flex items-center justify-center group-hover:scale-125 transition-transform">
              <div className="w-2 h-2 rounded-full bg-gold" />
            </div>

            <StoneCard variant="sky" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gold/15 pb-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-sky-deep border border-sky-light/25 flex items-center justify-center text-gold shrink-0">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-stone-sand">
                    {st.name}
                  </h3>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold bg-sky-dark/80 px-2.5 py-1 rounded-lg border border-gold/20 shrink-0">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{st.period}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-sky-light">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{st.region}</span>
              </div>

              <p className="text-stone-medium text-xs sm:text-sm leading-relaxed">
                {st.description}
              </p>
            </StoneCard>

          </div>
        ))}
      </div>

    </div>
  )
}
