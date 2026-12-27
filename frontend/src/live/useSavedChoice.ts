import { useState } from 'react'

/** Like useState, but the choice is still there after a look at another tab and after a reload. */
export function useSavedChoice<T extends string>(key: string, choices: readonly T[], first: T) {
  const [choice, setChoice] = useState<T>(() => choices.find((one) => one === localStorage.getItem(key)) ?? first)
  function choose(next: T) {
    localStorage.setItem(key, next)
    setChoice(next)
  }
  return [choice, choose] as const
}
