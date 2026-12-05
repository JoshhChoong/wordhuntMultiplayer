import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { preloadWordBank } from './lib/wordBank'
import './index.css'

// Fetch the word bank while the player is still on the home screen
preloadWordBank()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
