declare module '*.yaml' {
  const data: unknown
  export default data
}

/** Set in vite.config.ts: true only in the Vercel build. */
declare const __SERVER__: boolean
