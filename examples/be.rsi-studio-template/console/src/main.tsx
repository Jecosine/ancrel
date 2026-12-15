import { createRoot } from 'react-dom/client'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import '@ancrel/workspace/model/styles.css'
import './studio.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
