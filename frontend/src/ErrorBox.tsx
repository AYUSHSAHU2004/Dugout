export default function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="my-4 rounded-lg border border-ball p-4">
      <p>{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 h-11 rounded-lg bg-light px-5 font-bold text-ink">
          Try again
        </button>
      )}
    </div>
  )
}
