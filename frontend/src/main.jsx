import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider'
import App from './App'
import DemoPage from "./pages/DemoPage"
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        {import.meta.env.VITE_DEMO === "true" ? <DemoPage /> : <App />}
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
)
