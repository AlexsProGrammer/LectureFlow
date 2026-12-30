import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { storage } from '../lib/storage'

/** Each language by its own name, whatever is selected. */
export const LANGUAGES = { de: 'Deutsch', en: 'English' }
export type Language = keyof typeof LANGUAGES

const STORAGE_KEY = 'lf-language'
const isLanguage = (value: string): value is Language => value in LANGUAGES

/** The saved choice, else the first language of the browser that we speak, else German. */
function initialLanguage(): Language {
  const saved = storage(() => localStorage.getItem(STORAGE_KEY))
  const wanted = [saved ?? '', ...navigator.languages.map((tag) => tag.slice(0, 2).toLowerCase())]
  return wanted.find(isLanguage) ?? 'de'
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
})

// One file per language, so that nobody downloads the one they do not read.
const loaders = { de: () => import('./locales/de.json'), en: () => import('./locales/en.json') }

async function load(language: Language) {
  if (!i18n.hasResourceBundle(language, 'translation')) {
    i18n.addResourceBundle(language, 'translation', (await loaders[language]()).default)
  }
}

/** Render only after this: until then there are no texts. */
export async function setupLanguage() {
  const language = initialLanguage()
  // Both files have the same keys, which a test makes sure of.
  await i18n.use(initReactI18next).init({ resources: {}, lng: language, fallbackLng: false, interpolation: { escapeValue: false } })
  await load(language)
}

/** Only a choice is saved, so that others keep following their browser. */
export async function chooseLanguage(language: Language) {
  storage(() => localStorage.setItem(STORAGE_KEY, language))
  await load(language)
  await i18n.changeLanguage(language)
}

export default i18n
