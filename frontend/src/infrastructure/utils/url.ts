/**
 * ============================================================================
 * Bengü Taş — Güvenilir Kök Dizin URL Çözücü (Infrastructure Utility)
 * ----------------------------------------------------------------------------
 * Görevi: GitHub Pages (/bengu-tas/) ve yerel geliştirme (/) ortamlarında
 * ONNX, WASM ve JSON model dosyalarının mutlak erişim adreslerini doğru üretir.
 * ============================================================================
 */

export function getAppRootUrl(): string {
  try {
    const parsed = new URL(window.location.href)
    let p = parsed.pathname
    if (!p.endsWith('/')) {
      if (!p.includes('.')) {
        p = p + '/'
      } else {
        p = p.substring(0, p.lastIndexOf('/') + 1)
      }
    }
    return parsed.origin + p
  } catch {
    return window.location.origin + '/'
  }
}
