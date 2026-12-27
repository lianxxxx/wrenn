// Saves of the same file run one after another, so two quick ones can't trip over each other
// and an older one can't land after a newer one. No Electron in here.

/** Makes a queue: give it the work, and it runs when everything before it is done (or failed) */
export function saveQueue(): <T>(run: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve()
  return (run) => {
    const result = last.then(run, run)
    // Keep the queue going even if this one fails
    last = result.catch(() => undefined)
    return result
  }
}
