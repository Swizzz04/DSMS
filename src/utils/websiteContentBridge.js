// websiteContentBridge.js — ALMIRENE DX
// The school's website content and branding (Settings -> School Info): school name, logo, colours,
// contact details, FAQ, programs. Read by the admin portal and the public website.
// Storage key: almirene_website_content. When the backend ships, only this file changes.

export const WEBSITE_CONTENT_KEY = 'almirene_website_content'

/** What is saved ({} when nothing is saved or storage can't be read). Defaults are applied by the caller. */
export function getWebsiteContent() {
  try {
    const saved = JSON.parse(localStorage.getItem(WEBSITE_CONTENT_KEY) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch { return {} }
}

/** Save the whole content object. Throws if storage is full, like a direct save. */
export function saveWebsiteContent(content) {
  localStorage.setItem(WEBSITE_CONTENT_KEY, JSON.stringify(content))
}
