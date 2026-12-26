import type { KeyboardEvent } from 'react'

export type Tab = 'Feed' | 'Scorecard' | 'Predict' | 'Chat' | 'Ask'

type Props = { tabs: Tab[]; selected: Tab; onSelect: (tab: Tab) => void }

/** The matching panel needs id="panel" and role="tabpanel". */
export default function Tabs({ tabs, selected, onSelect }: Props) {
  // Only the selected tab is reached with the Tab key. The arrow keys move between the tabs.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    const next = (tabs.indexOf(selected) + step + tabs.length) % tabs.length
    onSelect(tabs[next])
    event.currentTarget.querySelectorAll('button')[next].focus()
  }

  return (
    <div role="tablist" aria-label="Match centre" onKeyDown={onKeyDown} className="flex">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`tab-${tab}`}
          aria-selected={tab === selected}
          aria-controls="panel"
          tabIndex={tab === selected ? 0 : -1}
          onClick={() => onSelect(tab)}
          className={`h-11 min-w-11 flex-auto border-b-[3px] px-1 text-sm focus-visible:-outline-offset-3 ${
            tab === selected ? 'border-ball font-bold' : 'border-transparent text-haze hover:text-light'
          }`}
        >
          {tab}
        </button>
      ))}
    </div>
  )
}
