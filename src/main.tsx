import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import i18n, { loadOtherLanguages, startLanguage } from './i18n'
import './styles/global.css'
import App from './App.tsx'
import { fontsReady } from './lib/fontsReady'
import { addShareSheet } from './lib/nativeApp'
import { warmCovers } from './lib/kept/covers'
import { handOverStart } from './start/startScreen'

addShareSheet()

// The covers this phone has, ready before a screen asks for them.
void warmCovers()

void Promise.all([startLanguage(), fontsReady(i18n.language)]).then(() => {
  const root = document.getElementById('root')!
  handOverStart(root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  setTimeout(loadOtherLanguages, 3000)
})
