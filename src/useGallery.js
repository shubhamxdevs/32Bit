import { useEffect, useRef, useState } from 'react'
import { acceptCatalog, initialCatalog } from './catalog.js'

const guest = { user: null, likes: [], history: [] }

export function useGallery(api) {
  const [items, setItems] = useState(initialCatalog)
  const [profile, me] = useState(guest)
  const [live, setLive] = useState(false)
  const version = useRef({ catalog: 0, me: 0 })

  // A late response from startup must never overwrite a newer login or Studio edit.
  async function read(path, background = false) {
    const requests = version.current
    const ticket = ++requests[path]
    for (const delay of background ? [0, 3000, 12000, 30000] : [0]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      if (ticket !== requests[path]) return
      try {
        const result = await api(path)
        if (ticket !== requests[path]) return
        if (path === 'catalog') {
          setItems(acceptCatalog(result))
          setLive(true)
        } else {
          if (!Array.isArray(result?.likes) || !Array.isArray(result.history))
            throw Error('Invalid session')
          me(result)
        }
        return result
      } catch (err) {
        if (!background) throw err
      }
    }
  }

  useEffect(() => {
    const requests = version.current
    function sync() {
      void read('catalog', true)
      void read('me', true)
    }
    sync()
    window.addEventListener('online', sync)
    return () => {
      window.removeEventListener('online', sync)
      requests.catalog++
      requests.me++
    }
  }, [])

  function resetSession() {
    version.current.me++
    me(guest)
  }
  function reload() {
    // Explicit Studio refreshes should surface errors to the existing Studio UI.
    void read('me').catch(() => {})
    return read('catalog')
  }
  return { items, setItems, profile, refresh: () => read('me'), reload, resetSession, live }
}
