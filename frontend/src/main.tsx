import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-ext-400.css'
import '@fontsource/inter/latin-ext-500.css'
import '@fontsource/inter/latin-ext-600.css'
import '@fontsource/inter/latin-ext-700.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { setupLanguage } from './i18n/config'
import { useAuthStore } from './store/useAuthStore'
import { useConfigStore } from './store/useConfigStore'

// Versions before 0.4.0 kept the login token here.
sessionStorage.removeItem('lectureflow-auth')

// The settings first: without logins there is nobody to ask about.
void useConfigStore.getState().load().then(() => {
  if (useConfigStore.getState().loginEnabled) void useAuthStore.getState().load()
  else useAuthStore.setState({ status: 'ready' })
})

// A file that cannot be loaded leaves the keys in place of texts, which beats a white page.
void setupLanguage().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
})
