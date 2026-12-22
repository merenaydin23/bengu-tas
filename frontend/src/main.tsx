/**
 * ============================================================================
 * Bengü Taş — React Uygulaması Başlangıç Noktası (Entrypoint)
 * ----------------------------------------------------------------------------
 * Görevi: Kök HTML öğesini (#root) yakalar, global CSS stillerini yükler ve
 * ana App bileşenini React.StrictMode altında tarayıcı DOM ağacına bağlar.
 * ============================================================================
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
