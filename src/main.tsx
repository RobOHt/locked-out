import '@fontsource-variable/hanken-grotesk'
import './ui/page.css'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App.tsx'

createRoot(document.getElementById('root')!).render(<App />)
