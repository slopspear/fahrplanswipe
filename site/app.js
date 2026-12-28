// Zusammenspiel: Ansichten wechseln, Farbschema, Ereignisse, Start
const TICK_MS = 20000;
const root = document.documentElement;

// ---- Ansichten ----

const VIEWS = {
  swipen: {title: '', draw: () => flying || drawDeck()},
  plan: {title: 'nav.plan', draw: drawPlan},
  interessen: {title: 'nav.taste', draw: drawInterests},
};

// Findet dasselbe Bedienelement nach dem Neuzeichnen wieder
function selectorFor(element) {
  if (element.id) return '#' + element.id;
  return Object.entries(element.dataset)
    .map(([key, value]) => `[data-${key}="${CSS.escape(value)}"]`)
    .join('');
}

function show(event) {
  if (!language) return;
  if (location.hash === '#main') return skipToMain();
  const name = Object.keys(VIEWS).find(key => location.hash === '#' + key) || 'swipen';
  const view = $(name);
  for (const section of document.querySelectorAll('section')) section.hidden = section !== view;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = (VIEWS[name].title ? tr(VIEWS[name].title) + ', ' : '') + '40C3 Fahrplan-Swipe';
  if (!talks.length) return;

  const restoreFocus = name === 'swipen' ? () => {} : rememberFocus(view);
  VIEWS[name].draw();
  if (event?.type === 'hashchange') {
    $('main').scrollTop = 0;
    focusInPlace(visibleHeading());
  } else {
    restoreFocus();
  }
}
function skipToMain() {
  const section = document.querySelector('section:not([hidden])');
  history.replaceState(null, '', '#' + section.id);
  $('main').focus();
}
// Beim Neuzeichnen verschwindet das fokussierte Element. Fokus auf dasselbe Element legen, sonst auf die nächste Zeile,
// sonst auf die Überschrift
function rememberFocus(view) {
  const focused = document.activeElement;
  const selector = view.contains(focused) && selectorFor(focused);
  if (!selector) return () => {};
  const row = [...view.querySelectorAll('.row')].indexOf(focused.closest('.row'));
  return () => {
    const nextRow = view.querySelectorAll('.row')[row]?.querySelector('.title');
    focusInPlace(view.querySelector(selector) || nextRow || visibleHeading());
  };
}

// ---- Farbschema und Sprache ----

// Das Farbschema gilt nur für dieses Gerät, ohne Wahl entscheidet das System
const themeColors = [...document.querySelectorAll('[name=theme-color]')]; // erst dunkel, dann hell
function drawMode() {
  const mode = root.dataset.mode || 'auto';
  $('mode').innerHTML = icon(mode) + th('mode.' + mode);
  $('mode').setAttribute('aria-label', modeLabel());
  const colors = {dark: '#031202', light: '#dfeed5'};
  themeColors.forEach((meta, i) => (meta.content = colors[mode] || Object.values(colors)[i]));
}
const modeLabel = () => tr('mode.label', {mode: tr('mode.' + (root.dataset.mode || 'auto'))});
function nextMode() {
  const system = root.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  // Der erste Tipp wechselt immer sichtbar
  const order = ['', system === 'light' ? 'dark' : 'light', system];
  root.dataset.mode = order[(order.indexOf(root.dataset.mode || '') + 1) % order.length];
  writeLocal(KEY + '-schema', root.dataset.mode);
  drawMode();
  say(modeLabel());
}

async function changeLanguage(code) {
  try {
    await useLanguage(code);
  } catch (e) {
    console.warn(e);
    return toast(tr('loadError'));
  }
  drawnCard = null;
  drawMode();
  show();
  if ($('dialog').open) $('dialog').close();
}

// Beim ersten Start nach der Sprache der Vorträge fragen. Schließen ohne Wahl heißt beide
function askTalkLanguage() {
  if (option('lang') || isOver() || $('dialog').open) return;
  const buttons = [1, 2, 3].map(value => `<button data-lang="${value}">${th('talkLang.' + value)}</button>`);
  openDialog(
    `<article class="card" id="ask">
      <header><h2 tabindex="-1" id="dialogTitle" autofocus>${th('talkLang.ask')}</h2></header>
      <p class="note">${th('talkLang.note')} ${th('talkLang.later')}</p>
      <div class="buttons">${buttons.join('')}</div>
    </article>`,
    '#swipen:not([hidden]) #deck h2',
  );
}
$('dialog').addEventListener('close', () => {
  if (!$('dialog').open && $('ask') && !option('lang')) setOption('lang', 3);
});

// Hinweis auf die neue Adresse, von allein nur einmal je Gerät. Liegt gerade ein Dialog offen, dann nach ihm
const NEW_ADDRESS = 'https://slopspear.github.io/fahrplanswipe/';
let moveNoticeDue = false;
function showMoveOnce() {
  if (!moveNoticeDue || $('dialog').open) return;
  moveNoticeDue = false;
  writeLocal(KEY + '-umzug', '1');
  openMoveNotice();
}
function openMoveNotice() {
  openDialog(
    `<article class="card" id="moveNotice">
      <header><h2 tabindex="-1" id="dialogTitle" autofocus>${th('newHome.title')}</h2></header>
      <div class="note">
        <p>${th('newHome.intro')}</p>
        <ol>
          <li>${th('newHome.copy')}</li>
          <li>${th('newHome.open')}</li>
          <li>${th('newHome.paste')}</li>
        </ol>
        <p>${th('newHome.shifts')}</p>
      </div>
      <textarea id="moveData" rows="2" readonly hidden aria-label="${th('newHome.data')}"></textarea>
      <div class="buttons">
        <button id="moveCopy">${th('move.copy')}</button>
        <a class="btn" href="${NEW_ADDRESS}" target="_blank" rel="noopener">${th('newHome.link')}</a>
        <button data-close>${th('newHome.stay')}</button>
      </div>
    </article>`,
    '#moveOpen',
  );
}
$('dialog').addEventListener('close', showMoveOnce);

// ---- Ereignisse ----

// Knöpfe nach id, alle übrigen nach ihrem data-Attribut
const BUTTONS = {
  mode: nextMode,
  toastOk: closeToast,
  toastUndo() {
    closeToast();
    goBack();
    show();
    focusInPlace(visibleHeading());
  },
  undo() {
    goBack();
    drawDeck();
    if ($('undo').disabled) $('deck').querySelector('h2')?.focus();
  },
  ics: saveIcs,
  toTools: () => jumpTo($('tools')),
  only() {
    setOption('only', option('only') ? 0 : 1);
    show();
  },
  engelPaste: pasteShifts,
  engelRemove: removeShifts,
  copy: () => copyData($('data')),
  moveCopy: () => copyData($('moveData')),
  moveOpen: openMoveNotice,
  paste: pasteData,
};
const ACTIONS = {
  swipe: button => swipe(+button.dataset.swipe),
  set: button => rateInPlan(button.dataset.id, +button.dataset.set),
  open: openTalkDialog,
  close: () => $('dialog').close(),
  reload: () => location.reload(),
  compare: button => compareGroup(button.dataset.compare, selectorFor(button)),
  keep: button => settleComparison(button.dataset.keep),
  gone: button => removeGone(button.dataset.gone),
  day: button => jumpTo($('day' + button.dataset.day)),
  key: button => toggleTag(button.dataset.key),
  lang(button) {
    setOption('lang', +button.dataset.lang);
    $('dialog').close();
    show();
  },
};
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const action = BUTTONS[button.id] || ACTIONS[Object.keys(ACTIONS).find(name => name in button.dataset)];
  action?.(button);
});

const CHANGES = {
  hurdle: () => show(),
  lang(select) {
    const code = select.value;
    writeLocal(LANGUAGE_KEY, code);
    changeLanguage(code);
  },
  talkLang(select) {
    setOption('lang', +select.value);
    show();
  },
  lead(select) {
    setOption('lead', +select.value);
    show();
    askForNotifications();
  },
};
document.addEventListener('change', e => CHANGES[e.target.id]?.(e.target));

document.addEventListener('input', ({target}) => {
  if (target.id === 'engelInput' && target.value.trim()) return importShifts(target.value);
  if (target.id === 'search') return drawSearch(target.value);
  if (target.id !== 'hurdle') return;
  // Nur den Text nachziehen: Neuzeichnen würde den Regler unter dem Finger austauschen
  setOption('hurdle', +target.value);
  const text = hurdleText(currentPlan());
  $('hurdleText').textContent = text;
  target.setAttribute('aria-valuetext', text);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  addKeyword(+(e.submitter?.value || 1));
});

const ARROW_RATINGS = {ArrowLeft: -1, ArrowDown: 0.5, ArrowRight: 1, ArrowUp: 2};
document.addEventListener('keydown', e => {
  const value = ARROW_RATINGS[e.key];
  if (!value || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if ($('swipen').hidden || $('dialog').open || e.target.closest('.text')) return;
  e.preventDefault();
  swipe(value);
});

addEventListener('hashchange', show);

// Ein anderer Tab hat etwas geändert
addEventListener('storage', ({key, newValue}) => {
  if (key === KEY + '-schema') {
    root.dataset.mode = newValue || '';
    drawMode();
  } else if (key === LANGUAGE_KEY) {
    changeLanguage(preferredLanguage());
  } else if (key === KEY + '-engel') {
    angel = readAngel();
    if (!$('plan').hidden) show();
  } else if (key === KEY && newValue) {
    votes = combineVotes(votes, parseVotes(newValue));
    learn();
    if (!flying) show();
  }
});

// ---- Start ----

function tick() {
  remind();
  refreshCard();
  refreshPlan();
  updateSoonTags();
  refreshTalks();
}

function showLoadError(e) {
  console.error(e);
  addEventListener('online', () => location.reload());
  root.dataset.ready = '';
  const text = language ? th('loadError') : 'Laden fehlgeschlagen, bitte neu laden. / Loading failed, please reload.';
  const again = language ? th('retry') : 'Neu laden / Reload';
  for (const view of [$('deck'), $('plan'), $('interessen')]) {
    view.innerHTML = `<p class="note" role="alert">${text}</p><button data-reload>${again}</button>`;
  }
}

async function start() {
  try {
    await startLanguage();
    drawMode();
    root.dataset.ready = '';
    show();
    await loadTalks();
  } catch (e) {
    return showLoadError(e);
  } finally {
    startWorker(); // erst jetzt, damit der erste Abruf die Leitung für sich hat
  }
  sync().catch(e => {
    firstSyncDone();
    console.warn('Abgleich nicht verfügbar', e);
  });
  const patience = new Promise(resolve => setTimeout(resolve, 3000));
  Promise.race([firstSync, patience]).then(() => {
    askTalkLanguage();
    moveNoticeDue = !readLocal(KEY + '-umzug');
    showMoveOnce();
  });
  tick();
  setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', () => document.hidden || tick());
}

const canInstall = PWA && 'serviceWorker' in navigator;
// Ohne controller ist es der erste Besuch, dann ist nichts zu ersetzen
if (canInstall && navigator.serviceWorker.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    reloadIfHidden();
    document.addEventListener('visibilitychange', reloadIfHidden);
  });
}
async function startWorker() {
  if (!canInstall) return;
  navigator.storage?.persist?.();
  try {
    const registration = await navigator.serviceWorker.register('sw.js');
    setInterval(() => registration?.update().catch(() => {}), REFRESH_MS);
  } catch (e) {
    console.warn(e);
  }
}
// Eine neue Version zeigt sich, sobald niemand hinsieht und nichts halb Getipptes verloren ginge
function reloadIfHidden() {
  const typed = [...document.querySelectorAll('textarea, #word, #search')].some(field => field.value);
  if (document.hidden && !typed) location.reload();
}

start();
