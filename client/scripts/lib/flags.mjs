// Set only by the build command in vercel.json. GitHub Pages serves files and
// nothing else, so a Pages build must never mention the MCP server, the query API
// or JSON errors: this flag is what keeps them off its pages and catalogs.
// The client reads the same variable as __SERVER__ (vite.config.ts).
export const SERVER = process.env.VITE_SERVER_SURFACE === '1'
