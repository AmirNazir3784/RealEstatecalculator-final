// Homepage RealtorCRM early-access form.
// There is no email-list backend on this marketing site, so the form
// hands off to the real RealtorCRM signup (GET ?mode=create&email=...).
// This script only keeps the form's target in step with the central
// site config (assets/site-config.js), the same source the
// data-crm-link anchors use. Without JS the form still works via its
// hardcoded fallback action.
(function () {
  var form = document.getElementById('crm-access-form');
  if (!form) return;
  var base = window.siteConfig && window.siteConfig.crmBaseUrl;
  if (base) form.action = String(base).replace(/\/+$/, '') + '/';
})();
