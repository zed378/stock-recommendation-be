import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import './landing/landing.css'
import App from './App.tsx'

const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)

// Only the Indonesian home route matches the HTML produced at build time.
if (root.hasChildNodes() && location.pathname === '/' && !document.documentElement.hasAttribute('data-client')) {
  hydrateRoot(root, app)
} else {
  root.replaceChildren()
  document.documentElement.removeAttribute('data-client')
  createRoot(root).render(app)
}
