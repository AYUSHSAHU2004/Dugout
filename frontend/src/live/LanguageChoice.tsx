import { useSavedChoice } from './useSavedChoice'

const LANGUAGES = [
  { code: 'en-IN', name: 'English' },
  { code: 'hi-IN', name: 'हिन्दी' },
] as const

type Language = (typeof LANGUAGES)[number]['code']

/** The language of spoken questions. It is the same one in the Ask tab and in the Audio tab. */
export function useVoiceLanguage() {
  return useSavedChoice<Language>('dugout.voice-language', ['en-IN', 'hi-IN'], 'en-IN')
}

export default function LanguageChoice({ language, onSelect }: { language: Language; onSelect: (code: Language) => void }) {
  return (
    <div role="group" aria-label="Language you speak" className="flex">
      {LANGUAGES.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === language}
          onClick={() => onSelect(code)}
          className={`h-11 border px-3 text-sm first:rounded-l-lg last:rounded-r-lg ${
            code === language ? 'border-light bg-light font-bold text-ink' : 'border-haze text-haze'
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
