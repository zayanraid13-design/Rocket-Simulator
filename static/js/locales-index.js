// Locale table registry and language metadata for the 20 supported locales.
import en from './locales/en.js';
import es from './locales/es.js';
import fr from './locales/fr.js';
import tr from './locales/tr.js';
import el from './locales/el.js';
import it from './locales/it.js';
import de from './locales/de.js';
import pt from './locales/pt.js';
import nl from './locales/nl.js';
import zh from './locales/zh.js';
import pl from './locales/pl.js';
import ru from './locales/ru.js';
import hi from './locales/hi.js';
import ur from './locales/ur.js';
import syl from './locales/syl.js';
import ar from './locales/ar.js';
import id from './locales/id.js';
import si from './locales/si.js';
import ga from './locales/ga.js';
import cy from './locales/cy.js';

export const LOCALE_TABLES = Object.freeze({
  en, es, fr, tr, el, it, de, pt, nl, zh, pl, ru, hi, ur, syl, ar, id, si, ga, cy,
});

export const LANGUAGES = Object.freeze([
  { code: 'en', label: 'English', name: 'English', dir: 'ltr' },
  { code: 'es', label: 'Español', name: 'Español', dir: 'ltr' },
  { code: 'fr', label: 'Français', name: 'Français', dir: 'ltr' },
  { code: 'tr', label: 'Türkçe', name: 'Türkçe', dir: 'ltr' },
  { code: 'el', label: 'Ελληνικά', name: 'Ελληνικά', dir: 'ltr' },
  { code: 'it', label: 'Italiano', name: 'Italiano', dir: 'ltr' },
  { code: 'de', label: 'Deutsch', name: 'Deutsch', dir: 'ltr' },
  { code: 'pt', label: 'Português', name: 'Português', dir: 'ltr' },
  { code: 'nl', label: 'Nederlands', name: 'Nederlands', dir: 'ltr' },
  { code: 'zh', label: '简体中文', name: '简体中文', dir: 'ltr' },
  { code: 'pl', label: 'Polski', name: 'Polski', dir: 'ltr' },
  { code: 'ru', label: 'Русский', name: 'Русский', dir: 'ltr' },
  { code: 'hi', label: 'हिन्दी', name: 'हिन्दी', dir: 'ltr' },
  { code: 'ur', label: 'اردو', name: 'اردو', dir: 'rtl' },
  { code: 'syl', label: 'সিলেটি', name: 'সিলেটি', dir: 'ltr' },
  { code: 'ar', label: 'العربية', name: 'العربية', dir: 'rtl' },
  { code: 'id', label: 'Bahasa Indonesia', name: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'si', label: 'සිංහල', name: 'සිංහල', dir: 'ltr' },
  { code: 'ga', label: 'Gaeilge', name: 'Gaeilge', dir: 'ltr' },
  { code: 'cy', label: 'Cymraeg', name: 'Cymraeg', dir: 'ltr' },
]);

export const RTL_LOCALES = Object.freeze({ ur: true, ar: true });
