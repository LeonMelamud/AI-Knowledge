import { useEffect } from 'react'

const SITE_NAME = 'Guide to AI'
/** The home page title. Keep it equal to HOME_TITLE in scripts/lib/content.mjs (tested). */
const HOME_TITLE = 'Guide to AI (ai-know.org): AI Knowledge Base in English and Hebrew'

/** Updates document title (and meta description) on client-side navigation.
 *  Crawlers get the same values from the prerendered HTML (scripts/prerender.mjs). */
export function usePageMeta(title: string, description?: string) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : HOME_TITLE
    if (description) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    }
  }, [title, description])
}
