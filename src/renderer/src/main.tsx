import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { AppProvider } from './state'
import { CoachModelProvider } from './components/EasyCoach'
import './styles/tokens.css'
import './styles/app.css'
import './styles/analysis.css'

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <AppProvider><CoachModelProvider><App /></CoachModelProvider></AppProvider>
  </HashRouter>
)
