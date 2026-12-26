import { useEffect, useState } from 'react'

const DESKTOP = '(min-width: 1024px)' // The same width as Tailwind's "lg".

export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => matchMedia(DESKTOP).matches)
  useEffect(() => {
    const query = matchMedia(DESKTOP)
    const update = () => setIsDesktop(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return isDesktop
}
