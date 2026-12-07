// Which campus Settings is working on, and who may change the Fee Structure.
// Pure functions (no React, no storage) so the rules can be unit tested.
//
// Campus-only Settings (docs 26.6): every campus owns its own configuration and the header
// Campus menu is the only campus picker. Accounts without a campus of their own (Technical Admin
// and the School Owner) pick a campus there first; everyone else works on their own campus.

// Roles that have no campus of their own and get the header Campus menu (see Header.jsx).
export const HEADER_CAMPUS_ROLES = ['technical_admin', 'admin']

// Roles that may look at the Fee Structure but never change it. The School Owner is a
// read-only, executive role (ROLE_DEFINITIONS.admin).
export const FEE_VIEW_ONLY_ROLES = ['admin']

// Roles that may use "Reset to Default" in Fee Structure. Reset wipes a campus's real pricing,
// so it stays with the Technical Admin.
export const FEE_RESET_ROLES = ['technical_admin']

export function picksCampusInHeader(user) {
  return !!user && HEADER_CAMPUS_ROLES.includes(user.role)
}

/**
 * The campus Settings is working on.
 * @param {object} user             the logged-in account ({ role, campus, campusKey })
 * @param {string} headerCampusKey  the header Campus menu value ('all' or a campus key)
 * @param {Array}  activeCampuses   [{ key, name }]
 * @returns {{ key: string, name: string, needsPick: boolean }}
 *   needsPick = true when the account must choose a campus in the header first.
 */
export function resolveSettingsCampus(user, headerCampusKey, activeCampuses) {
  if (!user) return { key: '', name: '', needsPick: false }
  if (picksCampusInHeader(user)) {
    const campus = (activeCampuses || []).find(c => c.key === headerCampusKey)
    return campus
      ? { key: campus.key, name: campus.name, needsPick: false }
      : { key: '', name: '', needsPick: true }
  }
  return { key: user.campusKey || '', name: user.campus || '', needsPick: false }
}

export function canEditFees(user) {
  return !!user && !FEE_VIEW_ONLY_ROLES.includes(user.role)
}

export function canResetFees(user) {
  return !!user && FEE_RESET_ROLES.includes(user.role)
}
