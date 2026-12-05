import '@ancrel/tokens/css'
import '@ancrel/tokens/css/compat-dark-class.css'
import '@ancrel/ui/styles.unlayered.css'
import '@ancrel/workspace/styles.unlayered.css'
import '@ancrel/math/styles.unlayered.css'
import './index.css'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
