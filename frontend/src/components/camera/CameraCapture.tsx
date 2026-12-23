/**
 * ============================================================================
 * Bengü Taş — Canlı Kamera & Galeri Yakalama Bileşeni (UI Component)
 * ----------------------------------------------------------------------------
 * Görevi: Mobil ve masaüstü kameraları açar, sarı rehber vizör çerçevesini
 * gösterir; çekim anında CSS object-cover ters haritalaması ile yalnızca
 * çerçeve içindeki pikselleri birebir (WYSIWYG) kırparak OCR hattına iletir.
 * ============================================================================
 */

import React, { useRef, useState, useEffect, useCallback } from 'react'
import { Camera, RefreshCw, Upload, AlertCircle, Info, Sparkles } from 'lucide-react'

export interface CameraCaptureProps {
  onCapture: (capturedCanvas: HTMLCanvasElement, previewDataUrl?: string, isPreCropped?: boolean) => void
  onError?: (err: Error) => void
  disabled?: boolean
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  onCapture,
  onError,
  disabled = false
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const guideBoxRef = useRef<HTMLDivElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Kamera akışını durdurma yardımcı fonksiyonu
  const stopStream = useCallback((mediaStream: MediaStream | null) => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop())
    }
  }, [])

  // Kamera başlatma
  const startCamera = useCallback(async () => {
    setIsLoading(true)
    setCameraError(null)

    // Önceki akışı kapat
    if (stream) {
      stopStream(stream)
      setStream(null)
    }

    // HTTPS veya localhost kontrolü (FR-CAM-6)
    const isSecure = window.isSecureContext || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    if (!isSecure) {
      setCameraError('Kamera erişimi için güvenli bağlantı (HTTPS) gereklidir. Lütfen dosya yükleme yedeğini kullanınız.')
      setIsLoading(false)
      return
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Tarayıcınız kamera akışını desteklemiyor. Lütfen fotoğraf yükleyerek devam ediniz.')
      setIsLoading(false)
      return
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 }
        },
        audio: false
      }

      const newStream = await navigator.mediaDevices.getUserMedia(constraints)
      setStream(newStream)

      if (videoRef.current) {
        videoRef.current.srcObject = newStream
        await videoRef.current.play()
      }
      setIsLoading(false)
    } catch (err) {
      console.warn('Kamera açma hatası:', err)
      const errorMsg =
        (err as Error).name === 'NotAllowedError'
          ? 'Kamera izni verilmedi. Aşağıdaki butonla kâğıttaki yazının fotoğrafını yükleyebilirsiniz.'
          : 'Kamera açılamadı. Cihazınızda kamera meşgul olabilir veya desteklenmiyor olabilir.'
      setCameraError(errorMsg)
      setIsLoading(false)
      onError?.(err as Error)
    }
  }, [facingMode, stopStream, onError])

  // Bileşen yüklendiğinde kamerayı aç, ayrılınca durdur (FR-CAM-5)
  useEffect(() => {
    startCamera()

    return () => {
      if (stream) {
        stopStream(stream)
      }
    }
  }, [facingMode])

  // Sekme gizlenince kamera akışını durdur (FR-CAM-5)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && stream) {
        stopStream(stream)
        setStream(null)
      } else if (!document.hidden && !stream && !cameraError) {
        startCamera()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [stream, cameraError, startCamera, stopStream])

  // Ön/arka kamera değiştir (FR-CAM-2)
  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
  }

  // Fotoğraf Çek / Yakala (FR-CAM-3): Yalnızca ekrandaki sarı rehber çerçevesinin içini yakalar (object-cover hassas haritalama)
  const handleCapture = () => {
    if (!videoRef.current) return

    const video = videoRef.current
    const vw = video.videoWidth || 1280
    const vh = video.videoHeight || 720

    let sx = 0
    let sy = 0
    let sw = vw
    let sh = vh

    if (guideBoxRef.current) {
      const videoRect = video.getBoundingClientRect()
      const guideRect = guideBoxRef.current.getBoundingClientRect()
      if (videoRect.width > 0 && videoRect.height > 0 && guideRect.width > 0 && guideRect.height > 0) {
        // CSS object-cover ters dönüşümü: ekrandaki sarı kutuyu birebir video piksellerine eşle
        const coverScale = Math.max(videoRect.width / vw, videoRect.height / vh)
        const renderedW = vw * coverScale
        const renderedH = vh * coverScale
        const offsetX = (renderedW - videoRect.width) / 2
        const offsetY = (renderedH - videoRect.height) / 2

        const rawSx = (guideRect.left - videoRect.left + offsetX) / coverScale
        const rawSy = (guideRect.top - videoRect.top + offsetY) / coverScale
        const rawSw = guideRect.width / coverScale
        const rawSh = guideRect.height / coverScale

        sx = Math.max(0, Math.min(vw - 16, Math.round(rawSx)))
        sy = Math.max(0, Math.min(vh - 16, Math.round(rawSy)))
        sw = Math.max(16, Math.min(vw - sx, Math.round(rawSw)))
        sh = Math.max(16, Math.min(vh - sy, Math.round(rawSh)))
      }
    }

    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')

    if (ctx) {
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)
      const previewDataUrl = canvas.toDataURL('image/jpeg', 0.9)
      onCapture(canvas, previewDataUrl, true)
    }
  }

  // Dosya Yükleme Yedeği (FR-CAM-4)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0)
          const previewDataUrl = canvas.toDataURL('image/jpeg', 0.9)
          onCapture(canvas, previewDataUrl, false)
        }
      }
      img.src = event.target?.result as string
    }
    reader.readAsDataURL(file)
    // Aynı dosya yeniden seçilebilsin
    e.target.value = ''
  }

  return (
    <div className="relative w-full rounded-2xl overflow-hidden bg-sky-dark border-2 border-gold/30 shadow-2xl">
      
      {/* Gizli Dosya Seçici (Galeri veya Fotoğraf Çekme) */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Video Akışı */}
      <div className={`relative aspect-[4/3] sm:aspect-[16/9] w-full flex items-center justify-center overflow-hidden ${cameraError ? 'bg-sky-deep/40' : 'bg-slate-900'}`}>
        {cameraError ? (
          <div className="p-6 text-center max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-full bg-sky-navy border border-gold/30 text-gold flex items-center justify-center mx-auto shadow-sm">
              <AlertCircle className="w-6 h-6" />
            </div>
            <p className="text-sm text-stone-sand leading-relaxed">{cameraError}</p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gold text-white dark:text-sky-dark font-bold hover:bg-gold-light transition-all shadow-md active:scale-95 min-h-[44px]"
            >
              <Upload className="w-5 h-5" />
              <span>Fotoğraf Yükle</span>
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />

            {/* Yalnızca Çerçeve İçini Okuyan Net Vizör (Dışı Karartılmış) */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center px-1.5 py-3 sm:px-3 sm:py-5 overflow-hidden">
              <div
                ref={guideBoxRef}
                className="relative w-[98%] max-w-3xl aspect-[15/5] sm:aspect-[18/5] border-2 border-dashed border-gold rounded-2xl flex items-end justify-center pb-2 shadow-[0_0_0_9999px_rgba(8,15,28,0.58)]"
              >
                {/* Köşe Süsleri */}
                <div className="absolute -top-2 -left-2 w-6 h-6 border-t-4 border-l-4 border-gold rounded-tl-lg" />
                <div className="absolute -top-2 -right-2 w-6 h-6 border-t-4 border-r-4 border-gold rounded-tr-lg" />
                <div className="absolute -bottom-2 -left-2 w-6 h-6 border-b-4 border-l-4 border-gold rounded-bl-lg" />
                <div className="absolute -bottom-2 -right-2 w-6 h-6 border-b-4 border-r-4 border-gold rounded-br-lg" />

                <span className="text-[11px] sm:text-xs font-semibold text-stone-sand bg-sky-dark/90 px-3 py-1 rounded-full border border-gold/40 shadow-sm backdrop-blur-sm">
                  Sadece bu çerçevenin içi okunur
                </span>
              </div>
            </div>

            {/* Kamera Değiştir Butonu (Mobil için büyük dokunma alanı) */}
            <button
              onClick={toggleFacingMode}
              className="absolute top-3 right-3 p-3 rounded-full bg-sky-dark/80 hover:bg-sky-dark text-gold border border-gold/40 backdrop-blur-md transition-all active:scale-95 min-h-[44px] min-w-[44px] flex items-center justify-center shadow-lg"
              title="Kamerayı Değiştir (Ön / Arka)"
              aria-label="Kamera Değiştir"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Dokunmatik Dostu Mobil Alt Kumanda Çubuğu */}
      <div className="p-3 sm:p-5 bg-gradient-to-t from-sky-dark to-sky-navy border-t border-gold/20 flex flex-col sm:flex-row items-center justify-between gap-3">
        
        {/* İpucu Kutusu */}
        <div className="flex items-start gap-2 text-xs text-stone-medium max-w-md w-full sm:w-auto">
          <Info className="w-4 h-4 text-gold shrink-0 mt-0.5" />
          <span>
            Koyu kalemle beyaz kâğıda <strong className="text-gold">el yazısı veya büyük harflerle</strong> yazınız.
          </span>
        </div>

        {/* Eylem Butonları: Mobilde ortalanmış deklanşör */}
        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          {/* Fotoğraf Yükle Butonu */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-sky-navy hover:bg-sky-deep text-stone-sand border border-gold/30 text-xs sm:text-sm font-semibold transition-all active:scale-95 min-h-[48px]"
            title="Galeriden Fotoğraf Seç"
          >
            <Upload className="w-4 h-4 text-gold" />
            <span>Yükle</span>
          </button>

          {/* Ana Deklanşör Butonu (Yazıyı Oku) */}
          {!cameraError && (
            <button
              onClick={handleCapture}
              disabled={disabled || isLoading}
              className="flex-2 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-sky-light via-gold to-gold-light text-white dark:text-sky-dark text-sm sm:text-base font-bold shadow-md shadow-gold/25 hover:shadow-gold/40 transition-all active:scale-95 disabled:opacity-50 min-h-[48px]"
            >
              <Camera className="w-5 h-5" />
              <span>Yazıyı Oku</span>
              <Sparkles className="w-4 h-4 animate-pulse" />
            </button>
          )}
        </div>

      </div>

    </div>
  )
}
