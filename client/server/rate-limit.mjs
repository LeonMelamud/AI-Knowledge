// A fixed window per IP address, held in memory. Each server instance counts on its own,
// which the documentation says; it is there to stop one runaway client, not to meter use.
// Nothing is stored: the whole table is dropped when the window ends.
const MAX_ADDRESSES = 10_000

export function createRateLimiter({ requests, seconds }, now = Date.now) {
  let windowEnds = 0
  let counts = new Map()
  return (address) => {
    if (now() >= windowEnds || counts.size >= MAX_ADDRESSES) {
      windowEnds = now() + seconds * 1000
      counts = new Map()
    }
    const used = (counts.get(address) ?? 0) + 1
    counts.set(address, used)
    return {
      allowed: used <= requests,
      remaining: Math.max(0, requests - used),
      resetSeconds: Math.max(1, Math.ceil((windowEnds - now()) / 1000)),
    }
  }
}
