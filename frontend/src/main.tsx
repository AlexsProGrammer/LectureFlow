// First: it has to run before any schema is built.
import './lib/zodSetup'
import '@fontsource/inter'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './i18n/config'
import { useAuthStore } from './store/useAuthStore'
import { useConfigStore } from './store/useConfigStore'

// Versions before 0.4.0 kept the login token here.
sessionStorage.removeItem('lectureflow-auth')

// The settings first: without logins there is nobody to ask about.
void useConfigStore.getState().load().then(() => {
  if (useConfigStore.getState().loginEnabled) void useAuthStore.getState().load()
  else useAuthStore.setState({ status: 'ready' })
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
