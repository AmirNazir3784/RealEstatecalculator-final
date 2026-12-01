import { useCallback, useEffect, useState } from "preact/hooks";

function getI18nApi() {
  return (typeof window !== "undefined" && window.App && window.App.i18n) || null;
}

/**
 * Subscribe to CRM locale changes (`realtorcrm:language`) and expose
 * translation + Intl formatting helpers backed by `App.i18n`.
 */
export function useI18n() {
  const api = getI18nApi();
  const [locale, setLocale] = useState(() => (api && api.locale ? api.locale() : "en"));

  useEffect(() => {
    const onLanguage = (ev) => {
      const next = ev && ev.detail && ev.detail.locale
        ? ev.detail.locale
        : (getI18nApi()?.locale?.() || "en");
      setLocale(next);
    };
    window.addEventListener("realtorcrm:language", onLanguage);
    return () => window.removeEventListener("realtorcrm:language", onLanguage);
  }, []);

  const t = useCallback((key, ...params) => {
    const i18n = getI18nApi();
    return i18n && i18n.t ? i18n.t(key, ...params) : key;
  }, [locale]);

  const formatNumber = useCallback((value, options) => {
    const i18n = getI18nApi();
    if (i18n && i18n.number) return i18n.number(value, options);
    return new Intl.NumberFormat(locale, options).format(value);
  }, [locale]);

  const formatDate = useCallback((value, options) => {
    const i18n = getI18nApi();
    if (i18n && i18n.date) return i18n.date(value, options);
    return new Intl.DateTimeFormat(locale, options).format(value);
  }, [locale]);

  return { locale, t, formatNumber, formatDate };
}
