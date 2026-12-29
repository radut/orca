import { useEffect, useRef } from 'react'

// The folder's name, seeded once per opening; the user's edits stand.
export function useSeedFolderName(name: string | null, setName: (name: string) => void): void {
  const seeded = useRef(false)
  useEffect(() => {
    if (name !== null && !seeded.current) {
      seeded.current = true
      setName(name)
    }
  }, [name, setName])
}
