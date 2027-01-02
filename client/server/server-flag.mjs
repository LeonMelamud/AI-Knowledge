// Import this before anything under scripts/lib: it makes the shared modules produce the
// server variant of every text, as the Vercel build did for the static files.
process.env.VITE_SERVER_SURFACE = '1'
