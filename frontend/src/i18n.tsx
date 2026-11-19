import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { translate, type Language, type Translate } from './translations'
const Context = createContext<{
  language: Language
  setLanguage: (language: Language) => void
  t: Translate
} | null>(null)
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem('nexus.language') === 'ar' ? 'ar' : 'en'
    } catch {
      return 'en'
    }
  })
  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
    document.title = translate(language, 'document_title')
    try {
      localStorage.setItem('nexus.language', language)
    } catch {}
  }, [language])
  const t: Translate = useCallback((key, params) => translate(language, key, params), [language])
  const value = useMemo(() => ({ language, setLanguage, t }), [language, t])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useI18n() {
  const value = useContext(Context)
  if (!value) throw Error('LanguageProvider required')
  return value
}
