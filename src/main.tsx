import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n'
import './styles/global.css'
import App from './App.tsx'
import { warmCovers } from './lib/kept/covers'

// The covers this phone has, ready before a screen asks for them.
void warmCovers()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
