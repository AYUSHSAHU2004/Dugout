import { useEffect, useRef, useState } from 'react'
import { momentText, type Moment } from './moment'
import { makePicture } from './momentPicture'

/** What the dialog offers. picture is the address of the image in this browser, or null if there is none. */
type Offer = { picture: string | null; text: string }

/** label says what is shared, for screen readers. getMoment is only called on a tap. */
export default function ShareButton({ label, getMoment }: { label: string; getMoment: () => Moment }) {
  const [offer, setOffer] = useState<Offer | null>(null)
  const busy = useRef(false) // A second tap must not open a second share sheet.

  async function share() {
    if (busy.current) return
    busy.current = true
    const moment = getMoment()
    const text = momentText(moment)
    const picture = await makePicture(moment).catch(() => null)
    if (!(await openShareSheet(picture, text))) {
      setOffer({ picture: picture && URL.createObjectURL(picture), text })
    }
    busy.current = false
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={share}
        className="-mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-haze hover:text-light"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" />
        </svg>
      </button>
      {offer && <ShareDialog offer={offer} onClose={() => setOffer(null)} />}
    </>
  )
}

/** The share sheet of the phone. false if there is none, or if it cannot take the picture. */
async function openShareSheet(picture: Blob | null, text: string): Promise<boolean> {
  // Computers get the dialog, where the picture can be downloaded.
  if (!('share' in navigator) || !matchMedia('(pointer: coarse)').matches) return false
  const data: ShareData = { text }
  if (picture) {
    data.files = [new File([picture], 'dugout.png', { type: 'image/png' })]
    if (!navigator.canShare?.(data)) return false
  }
  try {
    await navigator.share(data)
    return true
  } catch (error) {
    return (error as Error).name === 'AbortError' // The fan has closed the sheet, and that is no error.
  }
}

function ShareDialog({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState('')

  // The browser keeps the focus inside, closes it with Escape, and puts the focus back on the Share button.
  useEffect(() => {
    dialog.current?.showModal()
    return () => {
      if (offer.picture) URL.revokeObjectURL(offer.picture)
    }
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(offer.text)
      setCopied('Copied')
    } catch {
      setCopied('The browser did not allow copying. Select the text above instead.')
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Share this moment"
      onClose={onClose}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-haze bg-panel p-4 text-light backdrop:bg-night/80"
    >
      {offer.picture ? (
        // The text below says the same as the picture.
        <img src={offer.picture} alt="" className="mx-auto max-h-[45vh] rounded-lg" />
      ) : (
        <p className="text-sm font-bold">The picture could not be made, but you can share the text.</p>
      )}
      <p className="mt-3 text-sm wrap-anywhere select-text">{offer.text}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
        {offer.picture && (
          <a href={offer.picture} download="dugout.png" className="flex h-11 items-center rounded-lg bg-light px-4 text-ink">
            Download picture
          </a>
        )}
        <button type="button" onClick={copy} className="h-11 rounded-lg border-2 border-haze px-4">
          Copy text
        </button>
        <button type="button" onClick={() => dialog.current?.close()} className="h-11 rounded-lg px-4">
          Close
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm">
        {copied}
      </p>
    </dialog>
  )
}
