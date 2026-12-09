// escapeHtml.js — ALMIRENE DX
// Makes saved text safe to put inside HTML that is built as a string (print windows written with
// document.write). Names, notes and other values can come from the public enrollment form, so they
// must never be read as HTML: "<script>" has to print as the text "<script>", not run.
// Use it for every value placed in such a string; numbers formatted by the app are safe as they are.

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Text → HTML-safe text. null/undefined → ''. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ENTITIES[c])
}
