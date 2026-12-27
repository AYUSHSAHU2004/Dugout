type Props = { label: string; options: string[]; selected: string; onSelect: (option: string) => void }

/** Two or three buttons in a row, of which one is always pressed. */
export default function Choice({ label, options, selected, onSelect }: Props) {
  return (
    <div role="group" aria-label={label} className="flex">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === selected}
          onClick={() => onSelect(option)}
          className={`h-11 border px-4 text-sm first:rounded-l-lg last:rounded-r-lg ${
            option === selected ? 'border-light bg-light font-bold text-ink' : 'border-haze text-haze'
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  )
}
