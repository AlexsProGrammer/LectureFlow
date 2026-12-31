import { RouterProvider } from 'react-router-dom'
import { ConfirmDialog } from './components/ui/ConfirmDialog'
import { Toaster } from './components/ui/Toaster'
import { router } from './router'

function App() {
  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
      <ConfirmDialog />
    </>
  )
}

export default App
