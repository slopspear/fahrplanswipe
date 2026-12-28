// Übersetzung mit i18next. Eine Sprache = eine Datei in locales/ plus eine Zeile in locales/index.json.
// Die Namen der Themen und Schlagwörter sind deutsch und zugleich der Schlüssel, unter dem Schalter gespeichert sind.
// Übersetzt wird nur die Anzeige.
const SOURCE_LANGUAGE = 'de';
const FALLBACK_LANGUAGE = 'en';
const LANGUAGE_KEY = 'c3-swipe-40c3-sprache';
let languages = {}; // {de: 'Deutsch', …}
let language = '';
// Zeitangaben in der gewählten Sprache, jeweils aus Unix-Sekunden: 14:30, Sonntag 27. Dezember, 27, So, Sonntag
let formatTime, formatDay, formatDayNumber, formatWeekday, formatWeekdayLong;

const tr = (key, values) => i18next.t(key, values);
const formatDayShort = ts => tr('dayShort', {wd: formatWeekday(ts), d: formatDayNumber(ts)});
const formatList = items => new Intl.ListFormat(tr('locale')).format(items);

function tagName(tag) {
  const names = i18next.languages.map(code =>
    code === SOURCE_LANGUAGE ? tag : i18next.getResource(code, 'tags', tag, {keySeparator: false}),
  );
  return names.find(name => typeof name === 'string') ?? tag;
}

// Name einer Vortragssprache, leer bei unbekanntem Kürzel
function spokenLanguage(code) {
  try {
    const name = new Intl.DisplayNames(tr('locale'), {type: 'language', fallback: 'none'}).of(code);
    return name && name !== code ? name : '';
  } catch {
    return '';
  }
}

// „Deutsch“, „Übersetzung: Englisch“, „wird nicht aufgezeichnet“, soweit bekannt
function languageFacts(talk) {
  const names = codes => formatList(codes.map(spokenLanguage).filter(Boolean));
  const interpreted = names(talk.into);
  return [
    names(talk.langs),
    interpreted && tr('talk.interpreted', {languages: interpreted}),
    talk.norec && tr('talk.notRecorded'),
  ].filter(Boolean);
}

async function fetchLocale(name) {
  const response = await fetch(`locales/${name}.json`);
  if (!response.ok) throw Error(`${name}: ${response.status}`);
  return response.json();
}

async function loadLanguage(code) {
  if (i18next.hasResourceBundle(code, 'ui')) return;
  const {ui, tags = {}} = await fetchLocale(code);
  i18next.addResourceBundle(code, 'ui', ui);
  i18next.addResourceBundle(code, 'tags', tags);
}

async function useLanguage(code) {
  const loadFallback = loadLanguage(FALLBACK_LANGUAGE).catch(e => console.warn('Ersatzsprache fehlt', e));
  await Promise.all([loadLanguage(code), loadFallback]);
  await i18next.changeLanguage(code);
  language = code;

  const formatter = options => {
    const format = new Intl.DateTimeFormat(tr('locale'), {timeZone: 'Europe/Berlin', ...options});
    return ts => format.format(ts * 1000);
  };
  formatTime = formatter({hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  formatDay = formatter({weekday: 'long', day: 'numeric', month: 'long'});
  formatWeekday = formatter({weekday: 'short'});
  formatWeekdayLong = formatter({weekday: 'long'});
  // Manche Sprachen hängen etwas an („27.“, „27日“), hier zählt nur die Zahl
  const number = formatter({day: 'numeric'});
  formatDayNumber = ts => number(ts).match(/\d+/)[0];

  document.documentElement.lang = code;
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = tr(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-label]')) {
    element.setAttribute('aria-label', tr(element.dataset.i18nLabel));
  }
}

// Eigene Wahl, sonst die erste bekannte Sprache des Browsers, sonst Englisch
function preferredLanguage() {
  let stored;
  try {
    stored = localStorage.getItem(LANGUAGE_KEY);
  } catch {}
  const fromBrowser = navigator.languages.map(tag => tag.toLowerCase()).flatMap(tag => [tag, tag.split('-')[0]]);
  return [stored, ...fromBrowser].find(code => Object.hasOwn(languages, code)) || FALLBACK_LANGUAGE;
}

async function startLanguage() {
  languages = await fetchLocale('index');
  await i18next.init({
    lng: 'cimode',
    fallbackLng: FALLBACK_LANGUAGE,
    ns: ['ui', 'tags'],
    defaultNS: 'ui',
    resources: {},
    interpolation: {escapeValue: false}, // Texte werden beim Einsetzen mit th() maskiert
    showSupportNotice: false,
  });
  await useLanguage(preferredLanguage());
}
