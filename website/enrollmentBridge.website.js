/**
 * enrollmentBridge.website.js
 * ─────────────────────────────────────────────────────────────────
 * Browser-ready version of the enrollment bridge for the school
 * website (plain HTML, no bundler).
 *
 * Include BEFORE enrollment.js in enrollment.html:
 *   <script src="enrollmentBridge.website.js"></script>
 *   <script src="enrollment.js"></script>
 *
 * Exposes: window.ALMIRENE_Bridge.submitToAdminPortal(formData)
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'almirene_submissions';
  const COUNTER_KEY = 'almirene_ref_counter';

  // Campus and grade level arrive as the exact names the admin portal uses (the form builds its
  // dropdowns from the public catalog), so they are saved as they are. No translation tables.

  var TYPE_MAP = {
    new:        'New',
    transferee: 'Transferee',
    returnee:   'Returnee',
  };

  // ── Reference number prefix ──────────────────────────────────
  // Reads the tech-admin-configured prefix (Settings → School Info →
  // General Information → "Reference Number Prefix"), stored on
  // almirene_website_content same as everything else. 'ALMIRENE' is the
  // platform default until a school client sets their own — this must
  // match src/config/appConfig.js's DEFAULT_WEBSITE_CONTENT.referenceNumberPrefix
  // and src/utils/enrollmentBridge.js's almRefNo(), so admin-created and
  // website-submitted enrollments always share one prefix per school.
  function getRefPrefix() {
    try {
      var saved  = JSON.parse(localStorage.getItem('almirene_website_content') || '{}');
      var prefix = typeof saved.referenceNumberPrefix === 'string' ? saved.referenceNumberPrefix.trim() : '';
      return (prefix || 'ALMIRENE').toUpperCase();
    } catch (e) { return 'ALMIRENE'; }
  }

  // ── Generate reference number ──────────────────────────────────
  function generateRefNum() {
    var year    = new Date().getFullYear();
    var stored  = localStorage.getItem(COUNTER_KEY);
    var counter = stored ? parseInt(stored, 10) + 1 : 1000;
    localStorage.setItem(COUNTER_KEY, counter.toString());
    return getRefPrefix() + '-' + year + '-W' + String(counter).padStart(4, '0');
  }

  // ── Calculate age from birthDate string ───────────────────────
  function calcAge(birthDateStr) {
    if (!birthDateStr) return '';
    var bd    = new Date(birthDateStr);
    var today = new Date();
    var age   = today.getFullYear() - bd.getFullYear();
    if (today.getMonth() < bd.getMonth() ||
       (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) {
      age--;
    }
    return age >= 0 ? String(age) : '';
  }

  // ── Capitalize first letter ────────────────────────────────────
  function cap(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  // ── Normalize raw form data → portal format ────────────────────
  function normalize(raw, refNum) {
    return {
      id:              refNum,
      referenceNumber: refNum,
      status:          'pending',
      source:          'website',
      submittedDate:   new Date().toISOString(),

      student: {
        firstName:     raw.firstName     || '',
        middleName:    raw.middleName    || '',
        lastName:      raw.lastName      || '',
        birthDate:     raw.birthDate     || '',
        age:           calcAge(raw.birthDate),
        placeOfBirth:  raw.birthPlace    || '',
        gender:        cap(raw.gender),
        civilStatus:   cap(raw.civilStatus),
        religion:      raw.religion      || '',
        nationality:   cap(raw.nationality),
        address:       raw.address       || '',
        email:         raw.email         || '',
        contactNumber: raw.contactNumber || '',
      },

      enrollment: {
        campus:      raw.campus                     || '',
        gradeLevel:  raw.gradeLevel                 || '',
        studentType: TYPE_MAP[raw.studentType]       || raw.studentType || '',
        schoolYear:  raw.schoolYear                  || '2025-2026',
      },

      father: {
        name:          raw.fatherName       || '',
        occupation:    raw.fatherOccupation || '',
        contactNumber: raw.fatherContact    || '',
      },

      mother: {
        name:          raw.motherName       || '',
        occupation:    raw.motherOccupation || '',
        contactNumber: raw.motherContact    || '',
      },

      guardian: {
        name:          raw.guardianName     || '',
        relationship:  raw.guardianRelation || '',
        contactNumber: raw.guardianContact  || '',
      },

      previousSchool: {
        name:       raw.lastSchool        || raw.elementarySchool || '',
        address:    raw.schoolAddress     || raw.elementaryAddress || '',
        lastGrade:  raw.lastGrade         || '',
        schoolYear: raw.lastSchoolYear    || '',
        elementary: raw.elementarySchool ? {
          name: raw.elementarySchool || '', address: raw.elementaryAddress || '', year: raw.elementaryYear || ''
        } : null,
        juniorHigh: raw.juniorHighSchool ? {
          name: raw.juniorHighSchool || '', address: raw.juniorHighAddress || '', year: raw.juniorHighYear || ''
        } : null,
        seniorHigh: raw.seniorHighSchool ? {
          name: raw.seniorHighSchool || '', address: raw.seniorHighAddress || '', year: raw.seniorHighYear || ''
        } : null,
        lastCollege: raw.lastCollegeSchool ? {
          name: raw.lastCollegeSchool || '', address: raw.lastCollegeAddress || '', year: raw.lastCollegeYear || ''
        } : null,
      },
    };
  }

  // ── Load existing submissions ──────────────────────────────────
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  // ── Public API ─────────────────────────────────────────────────

  /**
   * submitToAdminPortal(rawFormData)
   * Called by enrollment.js after form submit.
   * @param {Object} rawFormData — Object.fromEntries(new FormData(form))
   * @returns {{ success: boolean, referenceNumber: string|null }}
   */
  function submitToAdminPortal(rawFormData) {
    try {
      var refNum      = generateRefNum();
      var normalized  = normalize(rawFormData, refNum);
      var submissions = load();
      submissions.push(normalized);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(submissions));

      // Notify admin portal if open in same browser
      try {
        window.dispatchEvent(new CustomEvent('almirene_new_submission', {
          detail: { referenceNumber: refNum }
        }));
      } catch (e) { /* ignore */ }

      console.log('[ALMIRENE Bridge] Enrollment saved:', refNum);
      return { success: true, referenceNumber: refNum };
    } catch (err) {
      console.error('[ALMIRENE Bridge] Save failed:', err);
      return { success: false, referenceNumber: null };
    }
  }

  /**
   * getPendingCount()
   * Returns the number of pending (unreviewed) submissions.
   */
  function getPendingCount() {
    return load().filter(function(s) { return s.status === 'pending'; }).length;
  }

  // ── Expose on window ───────────────────────────────────────────
  window.ALMIRENE_Bridge = {
    submitToAdminPortal: submitToAdminPortal,
    getPendingCount:     getPendingCount,
    getRefPrefix:        getRefPrefix,
  };
  window.CSHC_Bridge = window.ALMIRENE_Bridge; // back-compat alias, safe to remove once nothing references the old name

  console.log('[ALMIRENE Bridge] Ready. Pending submissions:', getPendingCount());

})();
