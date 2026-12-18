import { useState, useEffect } from 'react'
import { mailAction } from '../api/auth'

export function useMailEnabled() {
  const [enabled, setEnabled] = useState(null)
  useEffect(() => { mailAction('mail').then(setEnabled).catch(() => setEnabled("error")) }, [])
  return enabled
}
