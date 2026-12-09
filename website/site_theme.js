// ============================================================
// ALMIRENE DX PUBLIC WEBSITE — WEBSITE COLORS
// The website has its own 15 colours, separate from the admin portal's
// Primary/Secondary branding. The school (or Tech Admin) picks them in
// Settings → School Info → Website Colors; they are saved as
// almirene_website_content.websiteTheme.
//
// style.css holds the default monochrome palette in --site-* variables,
// so the site always looks right with no JS or nothing saved yet. This
// script replaces only the colours the school has set. Loaded in <head>,
// before paint, so the default colours never flash.
//
// Keep KEYS in step with WEBSITE_THEME_TOKENS in the admin's
// src/utils/websiteTheme.js. No gradients: every colour is solid.
// ============================================================
(function () {
  'use strict';

  // websiteTheme key → CSS variable on the website
  var KEYS = {
    headerBg:   '--site-header-bg',
    headerText: '--site-header-text',
    heroBg:     '--site-hero-bg',
    heroText:   '--site-hero-text',
    heroAccent: '--site-hero-accent',
    pageBg:     '--site-page-bg',
    altBg:      '--site-alt-bg',
    cardBg:     '--site-card-bg',
    heading:    '--site-heading',
    text:       '--site-text',
    muted:      '--site-muted',
    btnBg:      '--site-btn-bg',
    btnText:    '--site-btn-text',
    footerBg:   '--site-footer-bg',
    footerText: '--site-footer-text'
  };

  function isHex(v) {
    return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
  }

  var theme = {};
  try {
    var saved = JSON.parse(localStorage.getItem('almirene_website_content') || '{}');
    if (saved && saved.websiteTheme && typeof saved.websiteTheme === 'object') theme = saved.websiteTheme;
  } catch (e) { theme = {}; }

  var root = document.documentElement.style;
  Object.keys(KEYS).forEach(function (key) {
    if (isHex(theme[key])) root.setProperty(KEYS[key], theme[key].trim());
  });
})();
