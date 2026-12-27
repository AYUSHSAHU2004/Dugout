import type { Ball, MatchDetails } from '../types'

const STORE = 'snapshots'
export const SAVED_BALLS = 60

/** What the app shows without a network: one per match. updatedAt is when it was last known to be current. */
export type Snapshot = { matchId: string; updatedAt: number; details: MatchDetails; balls: Ball[] }

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // If a later version changes Snapshot, raise the 1 and delete the old store in onupgradeneeded.
    const request = indexedDB.open('dugout', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'matchId' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Replaces the saved snapshot of this match. */
export async function saveSnapshot(snapshot: Snapshot): Promise<void> {
  try {
    const database = await openDatabase()
    const writing = database.transaction(STORE, 'readwrite')
    writing.objectStore(STORE).put(snapshot)
    writing.oncomplete = () => database.close()
  } catch {
    // Some private windows have no IndexedDB. The app then works as before, only not offline.
  }
}

/** null if nothing was saved, or if this browser cannot save anything. */
export async function loadSnapshot(matchId: string): Promise<Snapshot | null> {
  try {
    const database = await openDatabase()
    const request = database.transaction(STORE).objectStore(STORE).get(matchId)
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => {
        database.close()
        resolve(request.result ?? null)
      }
      request.onerror = () => reject(request.error)
    })
  } catch {
    return null
  }
}
