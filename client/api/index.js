// The one Vercel Function of this site. vercel.json rewrites /api/* to it; GitHub Pages
// ignores this folder. Logic and tests live in ../server.
import { handle } from '../server/app.mjs'

export default { fetch: handle }
