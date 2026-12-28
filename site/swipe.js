// Swipe-Ansicht: Karte, Bewerten mit Finger, Maus und Tasten, Zurück
const ENOUGH_RATINGS = 15; // ab hier taugen die Vorschläge
const SWIPE_DISTANCE = 100;

let card; // Vortrag auf der Karte
let drawnCard = null;
let flying = false; // Karte fliegt gerade aus dem Bild
let held = false; // Karte wird gerade gezogen
const HOVER = matchMedia('(hover: hover)').matches;
const focusCard = () => ($('deck').querySelector('h2') || visibleHeading()).focus();

// Inhalt eines Vortrags, für die Karte und den Dialog
function talkDetails(talk, headingAttributes = '') {
  return talkHeader(talk, headingAttributes) + talkText(talk);
}
function talkHeader(talk, headingAttributes) {
  const upcoming = (byTitle[talk.t] || []).filter(date => end(date) > now());
  const dates = upcoming.length ? upcoming : [talk];
  const shown = dates.slice(0, 3).map(({ts}) => `<b>${formatWeekday(ts)}\u00a0${formatTime(ts)}</b>`);
  const more = dates.length > 3 ? ' ' + th('talk.more', {n: dates.length - 3}) : '';
  const facts = [th('talk.min', {n: talk.min}), esc(talk.room), ...languageFacts(talk).map(esc)];
  const subtitleLanguage = textLanguage(talk.s, talk.lang === 'en' ? 'en' : 'de');
  return `<header>
      <h2 tabindex="-1" ${headingAttributes} lang="${titleLanguage(talk)}">${esc(talk.t)}</h2>
      ${talk.s ? `<p lang="${subtitleLanguage}">${esc(talk.s)}</p>` : ''}
      <p>${shown.join(', ')}${more}, ${facts.join(', ')}</p>
      ${talk.norec ? `<p>${norecTag(talk)}</p>` : ''}
    </header>`;
}
function talkText(talk) {
  const track = talk.track ? `<li class="tag filled" lang="en">${esc(talk.track)}</li>` : '';
  const topics = talk.tp.map(topic => `<li class="tag">${esc(tagName(topic))}</li>`).join('');
  // Zeilenumbrüche bleiben in .text sichtbar, deshalb ohne welche zusammensetzen
  return [
    `<div class="text" tabindex="0" role="region" aria-label="${th('talk.desc')}">`,
    `<div lang="${textLanguage(talk.d)}">${talk.d ? esc(talk.d) : th('talk.noDesc')}</div>`,
    talk.who.length ? `<p class="who"><strong>${esc(talk.who.join(', '))}</strong></p>` : '',
    `<ul class="tags" aria-label="${th('talk.topics')}">${track}${topics}</ul>`,
    talk.url.startsWith('https://') ? `<p><a href="${esc(talk.url)}">${th('talk.hub')}</a></p>` : '',
    '</div>',
  ].join('');
}

function cardHtml() {
  if (card) {
    return `<article class="card"${tintAttribute(card)}>${talkDetails(card)}
      <div class="stamp" aria-hidden="true"></div></article>`;
  }
  if (isOver()) return `<p class="end">${th('over.deck')}</p><a href="#plan">${th('over.link')}</a>`;
  return `<p class="note">${th('deck.empty')}</p>`;
}

// keep: nur neu zeichnen, wenn sich an der Karte etwas geändert hat
function drawDeck({keep = false} = {}) {
  const pool = Object.values(byTitle)
    .map(dates => dates.find(talk => talk.ts > now() && inWantedLanguage(talk)))
    .filter(talk => talk && !rate(talk));
  if (!pool.includes(card)) {
    const same = card && pool.find(talk => talk.t === card.t || talk.id === card.id);
    card = same || nextCard(pool, model, ratedTalks(), now());
  }

  const html = cardHtml();
  const redraw = !keep || html !== drawnCard;
  if (redraw) {
    $('deck').innerHTML = drawnCard = html;
    if (card) makeDraggable($('deck').firstElementChild);
  }
  $('swipen').classList.toggle('over', isOver());
  for (const button of document.querySelectorAll('[data-swipe]')) button.disabled = !card;
  $('undo').disabled = !undoSteps.length;
  drawProgress();
  return redraw;
}
function drawProgress() {
  const rated = ratedTalks().length;
  const enough = rated >= ENOUGH_RATINGS;
  const hints = [tr('deck.info', {rated})];
  if (!enough && (rated || HOVER)) hints.push(tr('deck.need', {n: ENOUGH_RATINGS - rated}));
  if (HOVER) hints.push(tr('deck.keys'));
  else if (!rated) hints.push(tr('deck.touch'));
  $('info').textContent = hints.join(' ');
  $('progress').hidden = enough;
  $('progress').style.setProperty('--done', rated / ENOUGH_RATINGS);
}

// Neuer Fahrplan oder Vortrag hat begonnen: Karte nachziehen, aber nie eine, die gerade gezogen wird
function refreshCard() {
  if (!talks.length || $('swipen').hidden || flying || held) return;
  const before = card?.t;
  const focused = $('deck').contains(document.activeElement);
  if (!drawDeck({keep: true})) return;
  if (focused) focusCard();
  if (card?.t !== before) say(card ? tr('deck.new', {title: card.t}) : tr('deck.none'));
}

// ---- Bewerten und Zurück ----

// Je Schritt eine Liste {talk, value} mit den alten Werten, damit Swipe und Entscheidung zusammen zurückgehen
const undoSteps = [];
// Inzwischen kann ein neuer Fahrplan den Vortrag umbenannt oder gestrichen haben
const latest = talk => byId[talk.id] ?? talk;

function rateTalk(talk, value, {sameStep = false} = {}) {
  dropUndoToast();
  const current = latest(talk);
  const entry = {talk, value: rate(current)};
  if (sameStep && undoSteps.length) undoSteps.at(-1).push(entry);
  else undoSteps.push([entry]);
  vote(current.t, value, current.id);
}
function goBack() {
  dropUndoToast();
  const step = undoSteps.pop();
  if (!step) return;
  for (const {talk, value} of [...step].reverse()) vote(latest(talk).t, value, talk.id);
  const first = latest(step[0].talk);
  if (!step[0].value) card = byTitle[first.t]?.find(talk => talk.ts > now());
  say(tr('deck.undone', {title: first.t}));
}

function swipe(value) {
  if (!card || flying) return;
  const element = $('deck').firstElementChild;
  const focused = element.contains(document.activeElement);
  const talk = card;
  flying = true;
  showStamp(element, value, 1);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) flyOut(element, value);
  setTimeout(() => {
    const before = value >= 1 && chosenOverlaps();
    flying = false;
    rateTalk(talk, value);
    card = null;
    drawDeck();
    if (focused) focusCard();
    const when = card && `${formatWeekday(card.ts)} ${formatTime(card.ts)}`;
    const next = card ? tr('deck.next', {title: card.t, when, room: card.room}) : tr('deck.none');
    say(`${tr('plan.titled', {action: ratingText(value), title: talk.t})}. ${next}`);
    if (before) compareNewOverlaps(before, latest(talk).t, '#deck h2');
  }, 230);
}
function flyOut(element, value) {
  const targets = {2: 'translateY(-120%)', 0.5: 'translateY(120%)'};
  element.style.transition = 'transform .22s ease-in';
  element.style.transform = targets[value] || `translateX(${value * 130}%) rotate(${value * 12}deg)`;
}
function showStamp(element, value, opacity) {
  const stamp = element.querySelector('.stamp');
  stamp.textContent = ratingText(value);
  stamp.style.setProperty('--rating', ratingColor(value));
  stamp.style.opacity = opacity;
}

function makeDraggable(element) {
  let startX = null;
  let dx = 0;
  element.onpointerdown = e => {
    if (e.button || e.target.closest('a')) return;
    startX = e.clientX;
    dx = 0;
  };
  element.onpointermove = e => {
    if (startX === null || flying) return;
    dx = e.clientX - startX;
    if (Math.abs(dx) < 8) return;
    if (!element.hasPointerCapture(e.pointerId)) element.setPointerCapture(e.pointerId);
    held = true;
    element.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
    showStamp(element, dx < 0 ? -1 : 1, Math.min(1, Math.abs(dx) / 110));
  };
  element.onpointerup = element.onpointercancel = e => {
    if (startX === null) return;
    startX = null;
    held = false;
    if (e.type === 'pointerup' && Math.abs(dx) > SWIPE_DISTANCE) return swipe(Math.sign(dx));
    element.style.transform = '';
    showStamp(element, 1, 0);
    refreshCard();
  };
}
