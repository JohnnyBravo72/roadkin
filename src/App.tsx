import { RouterProvider } from 'react-router/dom'
import { createAppRouter } from './app/router'
import { IconSprite } from './components/icons/IconSprite'

const router = createAppRouter()

function App() {
  return (
    <>
      <IconSprite />
      <RouterProvider router={router} />
    </>
  )
}

export default App
