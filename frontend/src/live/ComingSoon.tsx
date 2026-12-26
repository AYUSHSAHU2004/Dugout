const TEXT = {
  Predict: 'Soon you can guess how many runs the next over will bring, and climb the leaderboard.',
  Chat: 'Soon you can talk to other fans here while the match goes on.',
  Ask: 'Soon you can ask questions about this match, such as who the top scorer is.',
}

export default function ComingSoon({ tab }: { tab: keyof typeof TEXT }) {
  return (
    <div className="py-10 text-center">
      <h2 className="text-lg font-bold">{tab} is coming soon</h2>
      <p className="mx-auto mt-2 max-w-xs text-haze">{TEXT[tab]}</p>
    </div>
  )
}
