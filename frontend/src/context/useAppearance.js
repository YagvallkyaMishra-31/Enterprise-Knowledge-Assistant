import { createContext, useContext } from 'react'

export const Appearance = createContext(null)
export const useAppearance = () => useContext(Appearance)
