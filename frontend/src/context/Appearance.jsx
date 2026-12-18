import { useEffect, useLayoutEffect, useState } from 'react'

import { Appearance } from './useAppearance'

export function AppearanceProvider({ children }) {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('appearance') === 'dark' } catch { return false }
  })
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('night', dark)
    return () => document.documentElement.classList.remove('night')
  }, [dark])
  useEffect(() => {
    function sync(event) {
      if (event.key === 'appearance') setDark(event.newValue === 'dark')
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function change(next) {
    setDark(next)
    try { localStorage.setItem('appearance', next ? 'dark' : 'light') } catch { /* Keep in memory. */ }
  }
  return <Appearance.Provider value={{ dark, setDark: change }}>{children}</Appearance.Provider>
}
