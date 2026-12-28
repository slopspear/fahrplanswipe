// Bausteine der Oberfläche: Maskierung, Sprachauszeichnung, Ansagen, Meldungen, Dialog
const $ = id => document.getElementById(id);
const esc = text => String(text).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const th = (key, values) => esc(tr(key, values)); // für alles, was ins HTML geht
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const visibleHeading = () => document.querySelector('section:not([hidden]) h1');
const focusInPlace = element => element?.focus({preventScroll: true});

const RATING_NAMES = {[-1]: 'no', 0.5: 'maybe', 1: 'yes', 2: 'must'}; // heißen so auch in Texten, Farben und Symbolen
const ratingText = value => tr('rate.' + RATING_NAMES[value]);
const ratingColor = value => `var(--${RATING_NAMES[value]})`;

const TRACK_COLORS = {
  Hardware: '#b78fbf',
  'Chaos Community Creations': '#7eae83',
  'Art, Culture and Beauty': '#fab93e',
  'Ethics, Society and Politics': '#eb6f83',
  Science: '#13aea3',
  'Security and Hacking': '#999fcd',
  Entertainment: '#b69d93',
  'DJ-Set': '#f28931',
  'live!': '#eb5d9d',
};
const tintAttribute = talk => (TRACK_COLORS[talk.track] ? ` style="--tint:${TRACK_COLORS[talk.track]}"` : '');

// Nur was der Fahrplan ausdrücklich ausschließt, bei fast der Hälfte der Termine fehlt die Angabe
const norecTag = talk => (talk.norec ? `<span class="tag norec">${th('talk.notRecorded')}</span>` : '');

// Sprache des Textes (nicht des Vortrags), damit Screenreader ihn richtig aussprechen
const GERMAN = /\b(der|die|das|und|ist|mit|für|ein|eine|zu|wir|im|von|auf|den|nicht)\b|[äöüß]/gi;
const ENGLISH = /\b(the|and|of|to|is|with|for|we|you|how|a|on|from|your|this|are)\b/gi;
function textLanguage(text, fallback = language) {
  const count = words => text.match(words)?.length || 0;
  const lead = count(GERMAN) - count(ENGLISH);
  return lead > 0 ? 'de' : lead < 0 ? 'en' : fallback;
}
function titleLanguage(talk) {
  const spoken = ['de', 'en'].includes(talk.lang) ? talk.lang : textLanguage(talk.d);
  return textLanguage(talk.t, spoken);
}

const timeTag = ts => `<time datetime="${new Date(ts * 1000).toISOString()}">${formatTime(ts)}</time>`;
const srOnly = html => `<span class="sr">${html}</span>`;

// ---- Ansagen und Meldungen ----

// Eine unsichtbare Zeile sagt Screenreadern an, was passiert ist
function say(text) {
  $('say').textContent = '';
  setTimeout(() => ($('say').textContent = text), 60);
}

let toastTimer;
let sticky = ''; // bleibt, bis sie bestätigt ist, auch wenn eine kurze Meldung dazwischenkommt
function toast(text, {undoable = false} = {}) {
  showToast(text, undoable);
  hideToastLater(undoable ? 10000 : 5000);
}
function stickyToast(text) {
  const waiting = sticky && !$('toast').hidden;
  sticky = waiting ? `${sticky}\n${text}` : text;
  showToast(sticky);
}
function showToast(text, undoable = false) {
  // Außerhalb eines offenen Dialogs wäre die Meldung verdeckt und nicht bedienbar
  if ($('dialog').open) $('dialog').append($('say'), $('toast'));
  clearTimeout(toastTimer);
  $('toast').querySelector('p').textContent = text;
  $('toastUndo').hidden = !undoable;
  $('toast').hidden = false;
  say(text);
}
function hideToastLater(ms) {
  toastTimer = setTimeout(
    () => ($('toast').matches(':hover, :focus-within') ? hideToastLater(2000) : closeToast()),
    ms,
  );
}
function closeToast() {
  clearTimeout(toastTimer);
  const shown = $('toast').querySelector('p').textContent;
  if (sticky && shown !== sticky) return showToast(sticky);
  sticky = '';
  $('toast').hidden = true;
}
// Die Meldung mit „Rückgängig“ gilt nur für den letzten Schritt. Kommt ein weiterer, verschwindet sie
function dropUndoToast() {
  if ($('toast').hidden || $('toastUndo').hidden) return;
  const focused = $('toast').contains(document.activeElement);
  closeToast();
  if (focused) focusInPlace(visibleHeading());
}

// ---- Dialog ----

let dialogOpener; // Selektor statt Element: Neuzeichnen ersetzt den auslösenden Knopf
function openDialog(html, opener) {
  releaseToast();
  $('dialog').innerHTML = html;
  dialogOpener = opener;
  $('dialog').showModal();
}
function releaseToast() {
  if ($('dialog').contains($('toast'))) document.body.append($('say'), $('toast'));
}
$('dialog').addEventListener('close', () => {
  if ($('dialog').open) return; // schon der nächste
  releaseToast();
  const focused = document.activeElement;
  if (focused === document.body || $('dialog').contains(focused)) {
    focusInPlace(document.querySelector(dialogOpener) || visibleHeading());
  }
});
