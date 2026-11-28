import './app.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useAppStore } from './stores/app-store'
import { loadTerminalFont } from './lib/terminal-fonts'

// Load the terminal font before any terminal is created, so xterm measures the real font
loadTerminalFont(useAppStore.getState().terminalFont).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})
