// campusConfigBridge.js — ALMIRENE DX
// Per-campus settings (Receipt & Payment, due dates, extensions, and the rest of a campus's config).
// Each campus has its own key so settings never bleed between campuses:
//   almirene_campus_cfg_{campusKey}   e.g. 'Carcar City Campus' -> almirene_campus_cfg_Carcar
// When the backend ships, only this file changes.

const PREFIX = 'almirene_campus_cfg_'

/** 'Carcar City Campus' -> 'Carcar'; no campus or 'all' -> 'all' (the school-wide setting) */
export function getCampusCfgKey(campusName) {
  if (!campusName || campusName === 'all') return 'all'
  return String(campusName).replace(/ (City |)Campus$/i, '').replace(/[^a-zA-Z]/g, '')
}

/** The saved config of a campus ({} when nothing is saved or storage can't be read) */
export function loadCampusCfg(campusName) {
  try {
    return JSON.parse(localStorage.getItem(`${PREFIX}${getCampusCfgKey(campusName)}`) || '{}')
  } catch { return {} }
}

/** Merge `updates` into a campus's config. Returns true when saved. */
export function saveCampusCfg(campusName, updates) {
  try {
    const existing = loadCampusCfg(campusName)
    localStorage.setItem(`${PREFIX}${getCampusCfgKey(campusName)}`, JSON.stringify({ ...existing, ...updates }))
    return true
  } catch { return false }
}
