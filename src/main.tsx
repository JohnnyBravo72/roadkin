import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import i18n from './i18n'
import './styles/global.css'
import App from './App.tsx'
import { fontsReady } from './lib/fontsReady'
import { addShareSheet } from './lib/nativeApp'
import { warmCovers } from './lib/kept/covers'

addShareSheet()

// The covers this phone has, ready before a screen asks for them.
void warmCovers()

void fontsReady(i18n.language).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
