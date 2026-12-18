import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/space-grotesk/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider'
import App from './App'
import DemoPage from "./pages/DemoPage"
import './index.css'

const hosted = import.meta.env.VITE_DEMO === 'true'
const workspace = hosted && location.pathname.startsWith('/workspace/')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter basename={workspace ? '/workspace' : '/'}>
      <AuthProvider>
        {hosted && !workspace ? <DemoPage /> : <App />}
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
)
