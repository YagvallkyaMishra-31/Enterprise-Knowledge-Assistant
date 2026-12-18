import { useState, useEffect } from 'react'
import { mailAction } from '../api/auth'

export function useMailEnabled() {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => { mailAction('mail').then(setEnabled).catch(() => setEnabled(false)) }, [])
  return enabled
}
