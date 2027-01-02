// Token counting, shared by the calculator page and the WebMCP tool of the same
// name so an agent and a human always get the same number.
//
// o200k_base is the vocabulary of OpenAI's GPT-4o and GPT-5 models. Its rank table is
// about 1.1 MB compressed, so it is its own chunk, fetched on the first count rather
// than with the page, and cached after that.
export const ENCODING = 'o200k_base'

let encodePromise: Promise<(text: string) => number> | null = null

export function loadEncoder() {
  encodePromise ??= Promise.all([import('js-tiktoken/lite'), import('js-tiktoken/ranks/o200k_base')])
    .then(([{ Tiktoken }, ranks]) => {
      const encoding = new Tiktoken(ranks.default)
      return (text: string) => encoding.encode(text).length
    })
    // Don't cache a rejection; each click should get a real attempt rather than
    // an instantly-resolved failure. (A 404'd chunk stays dead in the browser's
    // module map until reload — recovery there is the preloadError listener.)
    .catch((error) => {
      encodePromise = null
      throw error
    })
  return encodePromise
}
