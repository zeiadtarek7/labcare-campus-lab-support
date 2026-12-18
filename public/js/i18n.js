const SUPPORTED_LANGS = ['en', 'ar'];
const STORAGE_KEY = 'labcare_lang';

function lookupKey(dict, key) {
  const parts = String(key).split('.');
  let node = dict;
  for (const part of parts) {
    if (!node || typeof node !== 'object' || !(part in node)) {
      return null;
    }
    node = node[part];
  }
  return typeof node === 'string' ? node : null;
}

function interpolate(template, params) {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) =>
    params[name] !== undefined && params[name] !== null ? String(params[name]) : '',
  );
}

export function createI18n({ fetchImpl = (...args) => fetch(...args) } = {}) {
  const cache = new Map();
  let currentLang = 'en';
  let currentDict = {};

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED_LANGS.includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage access issues
    }
    const browserLang = (navigator.language || 'en').toLowerCase();
    return browserLang.startsWith('ar') ? 'ar' : 'en';
  }

  async function loadDictionary(lang) {
    if (cache.has(lang)) {
      return cache.get(lang);
    }
    const res = await fetchImpl(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Failed to load locale ${lang}`);
    }
    const data = await res.json();
    cache.set(lang, data);
    return data;
  }

  function t(key, params) {
    const raw = lookupKey(currentDict, key);
    if (raw === null) {
      return key;
    }
    return interpolate(raw, params);
  }

  function applyDocumentAttributes() {
    const root = document.documentElement;
    root.lang = currentLang;
    root.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('app.title');

    const metaDesc = document.getElementById('meta-description');
    if (metaDesc) {
      metaDesc.setAttribute('content', t('app.metaDescription'));
    }

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    });

    document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
    });

    const langToggle = document.getElementById('lang-toggle');
    if (langToggle) {
      langToggle.setAttribute('aria-label', t('nav.switchLangAria'));
    }
  }

  async function setLang(lang) {
    const target = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
    currentDict = await loadDictionary(target);
    currentLang = target;
    try {
      localStorage.setItem(STORAGE_KEY, target);
    } catch {
      // Ignore storage access issues
    }
    applyDocumentAttributes();
    return currentLang;
  }

  function formatDate(isoString) {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    const locale = currentLang === 'ar' ? 'ar-EG' : 'en-GB';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  function formatNumber(num) {
    const locale = currentLang === 'ar' ? 'ar-EG' : 'en-US';
    return new Intl.NumberFormat(locale).format(num);
  }

  return {
    detectInitialLang,
    setLang,
    getLang: () => currentLang,
    toggleLang: () => setLang(currentLang === 'ar' ? 'en' : 'ar'),
    t,
    applyDocumentAttributes,
    formatDate,
    formatNumber,
  };
}
