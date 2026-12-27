import { createContext, use } from 'react'
import { DEFAULTS, type Preferences, type SavedTheme } from './preferences'

/** A look being tried in the studio. */
export interface Draft {
  prefs: Preferences
  /** Chosen but not uploaded yet. */
  picture?: { blob: Blob; url: string }
}
export interface Appearance {
  prefs: Preferences
  themes: SavedTheme[]
  /** Applies at once, then stores it. Throws a message for the user when the account could not be reached. */
  save: (prefs: Preferences, themes?: SavedTheme[]) => Promise<void>
  draft: Draft | null
  setDraft: (draft: Draft | null) => void
  apply: (draft: Draft) => Promise<void>
  image?: string
  systemIsLight: boolean
  signedIn: boolean
}
export const AppearanceContext = createContext<Appearance>({
  prefs: DEFAULTS,
  themes: [],
  save: () => Promise.resolve(),
  draft: null,
  setDraft: () => undefined,
  apply: () => Promise.resolve(),
  systemIsLight: false,
  signedIn: false,
})
export const useAppearance = () => use(AppearanceContext)
