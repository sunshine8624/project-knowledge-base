import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ThemeProvider } from './components/theme/ThemeProvider'
import './index.css'
import './styles/theme.css'
import './styles/knowledge-demo.css'
import './styles/motion.css'
import './styles/navigation-icons.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider><App /></ThemeProvider>
  </React.StrictMode>,
)
