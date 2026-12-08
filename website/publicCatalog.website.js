/**
 * publicCatalog.website.js
 * ─────────────────────────────────────────────────────────────────
 * Reads the school's public catalog: the current school year, and the active campuses (name,
 * address, phone, email, school year), each campus's Basic Ed grade levels, and its college
 * programs with year levels. The admin portal publishes it
 * (src/utils/publicCatalogBridge.js) whenever Settings change.
 *
 * Include it BEFORE the scripts that use it:
 *   <script src="publicCatalog.website.js"></script>
 *
 * Exposes: window.ALMIRENE_Catalog.get()  →  catalog object, or null when there is none yet.
 *
 * Until the backend exists, it is read from the browser storage shared with the admin portal
 * (open the website at http://localhost:5173/site/ while developing). When the backend ships,
 * only this file changes: get() becomes a fetch of GET /api/public/catalog.
 */
(function () {
  'use strict';

  var KEY = 'almirene_public_catalog';

  function get() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!c || !Array.isArray(c.campuses)) return null;
      // Only campuses that offer something can be enrolled in or shown
      var campuses = c.campuses.filter(function (x) {
        return x && x.name && ((x.basicEd && x.basicEd.length) || (x.programs && x.programs.length));
      });
      return campuses.length ? { version: c.version, schoolYear: c.schoolYear || '', campuses: campuses } : null;
    } catch (e) {
      return null;
    }
  }

  window.ALMIRENE_Catalog = { get: get };
})();
