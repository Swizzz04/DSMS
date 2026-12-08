// publicCatalogBridge.js — ALMIRENE DX
// What the public website may show about the school's offerings: active campuses (name, address,
// public phone and email), each campus's current school year, its own Basic Ed grade levels in the
// school's order, and its college programs with their year levels. The admin portal publishes it whenever those settings change; the public
// website (website/) reads it to build its campus cards and the enrollment form's dropdowns.
//
// Storage key: almirene_public_catalog. No personal data is ever put here.
// When the backend ships: the website fetches GET /api/public/catalog instead, and this file
// stops writing (the server builds the same shape from the database).

export const PUBLIC_CATALOG_KEY = 'almirene_public_catalog'
export const PUBLIC_CATALOG_VERSION = 1

/**
 * Build the catalog from the admin config.
 * @param {object} p
 *   campuses         config.campuses (inactive ones are left out)
 *   groupsFor        (campusKey) => [{ label, options: [levels] }]   that campus's Basic Ed groups
 *   programYearsFor  (campusKey, program) => [year levels]
 *   schoolYearFor    (campusKey) => that campus's current school year, e.g. '2026-2027'
 *   schoolYear       the school-wide current school year
 * @returns {{ version, schoolYear, campuses: { key, name, address, phone, email, schoolYear,
 *            basicEd: { label, levels }[], programs: { name, levels }[] }[] }}
 *   College level names are the ones Enrollments uses: "<Program> - <Year level>".
 */
export function buildPublicCatalog({ campuses, groupsFor, programYearsFor, schoolYearFor = () => '', schoolYear = '' }) {
  return {
    version: PUBLIC_CATALOG_VERSION,
    schoolYear: schoolYear || '',
    campuses: (campuses || [])
      .filter(c => c && c.isActive !== false && c.key && c.name)
      .map(c => {
        const basicEd = c.hasBasicEd === false ? [] : (groupsFor(c.key) || [])
          .map(g => ({ label: g.label, levels: [...(g.options || [])] }))
          .filter(g => g.levels.length > 0)
        const programNames = c.hasCollege === false ? [] : (c.college?.programs ?? c.collegePrograms ?? [])
        const programs = programNames
          .map(p => ({ name: p, levels: (programYearsFor(c.key, p) || []).map(y => `${p} - ${y}`) }))
          .filter(p => p.levels.length > 0)
        return {
          key: c.key, name: c.name, address: c.address || '',
          phone: c.contactNumber || '', email: c.email || '',
          schoolYear: schoolYearFor(c.key) || '',
          basicEd, programs,
        }
      }),
  }
}

/** Save the catalog for the website. Writes only when it changed. Returns true when written. */
export function publishPublicCatalog(catalog) {
  try {
    const next = JSON.stringify(catalog)
    if (localStorage.getItem(PUBLIC_CATALOG_KEY) === next) return false
    localStorage.setItem(PUBLIC_CATALOG_KEY, next)
    return true
  } catch { return false }
}

/** The published catalog, or null when there is none (or it can't be read). */
export function getPublicCatalog() {
  try {
    const c = JSON.parse(localStorage.getItem(PUBLIC_CATALOG_KEY) || 'null')
    return c && Array.isArray(c.campuses) ? c : null
  } catch { return null }
}
