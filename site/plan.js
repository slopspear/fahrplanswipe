// Mein Fahrplan: Ansicht, Kalenderexport, Erinnerungen, Engelschichten einfügen
const LEAD_TIMES = [0, 5, 10, 15, 20, 30, 45, 60];
const SHIFT_EXPORT_URL = 'https://engel.events.ccc.de/shifts-json-export';

function currentPlan() {
  const isCandidate = talk => {
    if (isOver()) return rate(talk) >= 1;
    if (rate(talk)) return end(talk) > now();
    return talk.ts > now() && inWantedLanguage(talk);
  };
  return agenda(talks.filter(isCandidate), rate, model, hurdle() / 100, angel.list);
}
// Gewählt, aber nicht im Plan: Termine über vier Stunden und Lückenfüller ohne Platz
function leftoverTalks(plan) {
  const planned = new Set(plan.map(talk => talk.t));
  return Object.values(byTitle)
    .map(dates => dates.find(talk => isOver() || end(talk) > now()))
    .filter(talk => talk && rate(talk) > 0 && !planned.has(talk.t));
}

// ---- Zeilen ----

const dayTag = talk =>
  `<span class="day" aria-hidden="true">${esc(formatDayShort(talk.ts))}</span>${srOnly(formatDay(talk.ts) + ', ')}`;
const timeColumn = (talk, dated) =>
  `<p class="time">${dated ? dayTag(talk) : ''}${timeTag(talk.ts)}<br>` +
  `<small>${srOnly(th('until') + ' ')}${formatTime(end(talk))}</small></p>`;
const openButton = talk =>
  `<h3><button class="title" data-open="${esc(talk.id)}" aria-haspopup="dialog" lang="${titleLanguage(talk)}">` +
  `${esc(talk.t)}</button></h3>`;

// „Läuft gerade“ oder „In 20 min“, tick() hält den Text aktuell
function soonText(from, to) {
  if (now() >= to) return '';
  const minutes = Math.ceil((from - now()) / 60);
  if (minutes <= 0) return tr('plan.running');
  return minutes <= 60 ? tr('plan.soon', {n: minutes}) : '';
}
function soonTag(date) {
  const text = soonText(date.ts, end(date));
  return `<span class="tag filled soon" data-from="${date.ts}" data-to="${end(date)}"${text ? '' : ' hidden'}>${esc(text)}</span>`;
}
function updateSoonTags() {
  for (const tag of $('plan').querySelectorAll('.soon')) {
    tag.textContent = soonText(+tag.dataset.from, +tag.dataset.to);
    tag.hidden = !tag.textContent;
  }
}

function shiftRow(shift, dated) {
  const link = shift.url.startsWith('https://') ? `<a href="${esc(shift.url)}">${th('shift.link')}</a>` : '';
  return `<li class="row" style="--tint:#13aea3">
      ${timeColumn(shift, dated)}
      <div>
        <h3 class="title" lang="${textLanguage(shift.t)}">${esc(shift.t)}</h3>
        <p>${esc(shift.room)}</p>
        <p>${soonTag(shift)} <span class="tag filled">${th('shift.one')}</span> ${link}</p>
      </div>
    </li>`;
}

function talkRow(talk, {dated = false, note = '', found = false} = {}) {
  const rating = rate(talk);
  const tag = found ? foundTag(talk) : rating ? ratingTag(rating) : suggestionTag(talk);
  const track = talk.track ? `, <span lang="en">${esc(talk.track)}</span>` : '';
  const action = (value, text) =>
    `<button data-set="${value}" data-id="${esc(talk.id)}" ` +
    `aria-label="${th('plan.titled', {action: text, title: talk.t})}">${esc(text)}</button>`;
  return `<li class="row"${tintAttribute(talk)}>
      ${timeColumn(talk, dated)}
      <div>
        ${openButton(talk)}
        <p>${esc(talk.room)}${track}</p>
        <p>${soonTag(talk)} ${tag} ${movedNote(talk)} ${note}</p>
      </div>
      <div class="row-actions">
        ${rating >= 1 ? '' : action(1, ratingText(1))}
        ${rating < 0 ? '' : action(-1, ratingText(-1))}
      </div>
    </li>`;
}
const ratingTag = rating =>
  `<span class="tag filled" style="--tint:${ratingColor(rating)}">` +
  `${rating < 1 ? th('plan.filler') : esc(ratingText(rating))}</span>`;
function foundTag(talk) {
  const rating = rate(talk);
  if (!rating) return `<span class="tag">${th('plan.match', {p: Math.round(probability(model, talk) * 100)})}</span>`;
  return `<span class="tag filled" style="--tint:${ratingColor(rating)}">${esc(ratingText(rating))}</span>`;
}
const suggestionTag = talk =>
  `<span class="tag">${th('plan.fills', {p: Math.round(probability(model, talk) * 100)})}</span> ` +
  esc(suggestionReasons(talk));

// Bis zu drei Themen oder Schlagwörter, wegen denen ein Vortrag vorgeschlagen wird
function suggestionReasons(talk) {
  const switchedOn = model.rules.filter(rule => rule.value > 0 && rule.hit(talk)).map(rule => rule.key);
  const pull = ([key, weight]) => model[key] * weight;
  const liked = features(talk)
    .filter(([key]) => /^[TK]:/.test(key) && model[key] > 0.08 && !option(key))
    .sort((a, b) => pull(b) - pull(a))
    .map(([key]) => key);
  return [...switchedOn, ...liked]
    .slice(0, 3)
    .map(key => tagName(key.slice(2)))
    .join(', ');
}

// Eine Gruppe über Mitternacht steht am Tag ihres ersten Termins, abweichende Tage stehen in der Zeile
function dateRow(date, heading) {
  const dated = formatDay(date.ts) !== heading;
  return date.shift ? shiftRow(date, dated) : talkRow(date, {dated});
}
function groupRows(group, heading) {
  const rows = group.map(date => dateRow(date, heading)).join('');
  if (group.length < 2 || isOver()) return rows;
  const summary = group.length > 2 ? tr('clash.many', {n: group.length}) : overlapText(...group);
  const label = th('clash.compareThese', {titles: formatList(group.map(date => date.t))});
  const compare = group.every(date => date.shift)
    ? ''
    : `<button data-compare="${esc(lastRated(group).id)}" aria-label="${label}">${th('clash.compare')}</button>`;
  return `<li class="clash">
      <div class="head"><b>${th('clash.title')}</b><span>${esc(summary)}</span>${compare}</div>
      <ol class="rows">${rows}</ol>
    </li>`;
}

// ---- Ansicht ----

function drawPlan() {
  const title = `<h1 tabindex="-1">${th('nav.plan')}</h1>`;
  const plan = currentPlan();
  nextPlanChange = isOver() ? Infinity : findNextPlanChange(plan, leftoverTalks(plan));
  const stand = loadedAt && formatWhen(loadedAt / 1000);
  if (isOver()) {
    $('plan').innerHTML = title + retrospective(plan);
    return;
  }
  const search = $('search')?.value || '';
  $('plan').innerHTML = [
    title,
    isStale() ? `<p class="stale">${th('plan.stale', {when: stand})}</p>` : '',
    planIntro(),
    planButtons(),
    `<div class="controls"><label for="search">${th('plan.search')}</label>
      <input type="search" id="search" autocomplete="off" maxlength="60"></div>`,
    `<div id="planBody">${isSearch(search) ? searchResults(search) : planBody(plan)}</div>`,
    `<h2 id="tools" tabindex="-1">${th('plan.tools')}</h2>`,
    `<div class="controls"><button id="ics">${th('plan.ics')}</button></div>`,
    planSettings(plan),
    shiftSettings(),
    stand ? `<p class="note">${th('plan.stand', {when: stand})}</p>` : '',
  ].join('');
  $('search').value = search;
}

function planBody(plan) {
  const leftover = leftoverTalks(plan);
  const shown = [...plan.filter(talk => !option('only') || rate(talk) > 0), ...shiftsAhead()].sort(byTime);
  const days = groupDays(shown);
  return [
    goneTalks(),
    dayButtons([...days].map(([, groups]) => groups[0][0].ts)),
    dayLists(days),
    shown.length ? '' : emptyPlan(),
    leftoverList(th('plan.loose'), leftover, plan, talk => rate(talk) >= 1),
    leftoverList(th('plan.maybe'), leftover, plan, talk => rate(talk) < 1),
    `<p class="closing"><b>${esc(formatDayShort(closing))} ${formatTime(closing)}</b> ${th('over.end')}</p>`,
  ].join('');
}
function emptyPlan() {
  const key = ratedTalks().length ? 'plan.nothingLeft' : 'plan.empty';
  return `<p>${th(key)} <a href="#swipen">${th(key + 'Link')}</a></p>`;
}
function retrospective(plan) {
  const leftover = leftoverTalks(plan).filter(talk => rate(talk) >= 1);
  const shown = [...plan, ...shiftsAhead()].sort(byTime);
  const picked = shown.length || leftover.length ? 'over.picked' : 'over.none';
  return `<p class="note">${th('over.plan')} ${th(picked)}</p>
    ${dayLists(groupDays(shown))}
    ${leftover.length ? `<ul class="rows">${leftover.map(longTalkRow).join('')}</ul>` : ''}`;
}

function groupDays(shown) {
  const days = new Map(); // Überschrift -> Gruppen
  for (const group of groupOverlaps(shown)) {
    const heading = formatDay(group[0].ts);
    days.set(heading, [...(days.get(heading) || []), group]);
  }
  return days;
}
const dayLists = days =>
  [...days]
    .map(([heading, groups], i) => {
      const rows = groups.map(group => groupRows(group, heading)).join('');
      return `<h2 id="day${i}" tabindex="-1">${heading}</h2><ol class="rows">${rows}</ol>`;
    })
    .join('');

// ---- Suche ----

const MAX_HITS = 20;
const isSearch = text => text.trim().length > 1;
function searchResults(text) {
  const upcoming = Object.values(byTitle)
    .map(dates => dates.find(talk => end(talk) > now()))
    .filter(Boolean);
  const hits = searchTalks(upcoming, text).sort(byTime);
  const rows = hits.slice(0, MAX_HITS).map(talk => talkRow(talk, {dated: true, found: true}));
  const more = hits.length > MAX_HITS ? `<p>${th('plan.firstHits', {n: MAX_HITS})}</p>` : '';
  return `<h2 id="hitCount">${th('plan.hits', {count: hits.length})}</h2>${more}<ul class="rows">${rows.join('')}</ul>`;
}
let hitTimer;
function drawSearch(text) {
  $('planBody').innerHTML = isSearch(text) ? searchResults(text) : planBody(currentPlan());
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => $('hitCount') && say($('hitCount').textContent), 600);
}

function planIntro() {
  const rated = ratedTalks().length;
  const parts = [th('plan.intro')];
  if (angel.list.length) parts.unshift(th('plan.shiftsBlocked'));
  if (rated < ENOUGH_RATINGS) parts.push(th('plan.few', {count: rated}));
  return `<p class="note">${parts.join(' ')}</p>`;
}
function planButtons() {
  const only = !!option('only');
  return `<div class="controls">
      <button id="only" class="${only ? 'on' : ''}" aria-pressed="${only}">${th('plan.only')}</button>
      <button id="toTools">${th('plan.tools')}</button>
    </div>`;
}

const hurdleText = plan => tr('plan.hurdleText', {p: hurdle(), count: plan.filter(talk => !rate(talk)).length});
function planSettings(plan) {
  const lead = option('lead');
  const summary = th(lead ? 'plan.sumOn' : 'plan.sumOff', {min: lead, p: hurdle()});
  const leadOptions = LEAD_TIMES.map(min => {
    const selected = min === lead ? ' selected' : '';
    return `<option value="${min}"${selected}>${min ? th('plan.before', {min}) : th('plan.off')}</option>`;
  });
  const blocked = PWA && self.Notification?.permission === 'denied' ? th('plan.denied') : '';
  const leadNote = lead ? `${th('plan.whileOpen')} ${blocked} ${th('plan.icsAlarm')}` : th('plan.icsNote');
  return `<details id="settings"${$('settings')?.open ? ' open' : ''}>
      <summary>${th('plan.settings')} <span>${summary}</span></summary>
      <div>
        <div class="controls">
          <label for="lead">${th('plan.remind')}</label>
          <select id="lead" aria-describedby="leadNote">${leadOptions.join('')}</select>
        </div>
        <p class="note" id="leadNote">${leadNote}</p>
        <div class="controls">
          <label for="hurdle">${th('plan.hurdle')}</label>
          <input type="range" id="hurdle" min="5" max="95" step="5" value="${hurdle()}"
            aria-valuetext="${esc(hurdleText(plan))}" aria-describedby="hurdleNote">
          <span id="hurdleText" aria-hidden="true">${esc(hurdleText(plan))}</span>
        </div>
        <p class="note" id="hurdleNote">${th('plan.hurdleNote')}</p>
        <div class="controls"><button id="moveOpen">${th('newHome.button')}</button></div>
      </div>
    </details>`;
}

function shiftSettings() {
  const when = angel.at && `${formatWeekday(angel.at)} ${formatTime(angel.at)}`;
  const summary = angel.at ? th('shift.sum', {n: angel.list.length, when}) : th('shift.none');
  const boxHidden = $('engelBox')?.hidden === false ? '' : ' hidden';
  return `<details id="engel"${$('engel')?.open ? ' open' : ''}>
      <summary>${th('shift.title')} <span>${summary}</span></summary>
      <div>
        <ol>
          <li>
            <a class="btn" id="engelOpen" href="${SHIFT_EXPORT_URL}" target="_blank" rel="noopener noreferrer">
              ${th('shift.open')}</a>
            <p class="note">${th('shift.openNote')}</p>
          </li>
          <li>
            <button id="engelPaste">${th('shift.paste')}</button>
            <div id="engelBox"${boxHidden}>
              <label for="engelInput">${th('shift.field')}</label>
              <textarea id="engelInput" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
            </div>
            <p class="note">${th('shift.pasteNote')}</p>
          </li>
        </ol>
        ${angel.at ? `<button id="engelRemove">${th('shift.remove')}</button>` : ''}
      </div>
    </details>`;
}

// Gewählte Vorträge, die es im Fahrplan nicht mehr gibt
function goneTalks() {
  const titles = Object.keys(votes).filter(title => title[0] !== '#' && votes[title][0] >= 1 && !byTitle[title]);
  if (!titles.length) return '';
  const rows = titles.map(title => {
    const label = th('plan.titled', {action: tr('plan.remove'), title});
    return `<li class="row">
        <h3 lang="${textLanguage(title)}">${esc(title)}</h3>
        <div class="row-actions">
          <button data-gone="${esc(title)}" aria-label="${label}">${th('plan.remove')}</button>
        </div>
      </li>`;
  });
  return `<h2>${th('plan.gone')}</h2>
    <p class="note">${th('plan.goneNote')}</p>
    <ul class="rows" id="gone">${rows.join('')}</ul>`;
}
function removeGone(title) {
  vote(title, 0);
  show();
  toast(tr('plan.titled', {action: tr('plan.removed'), title}));
}

function dayButtons(starts) {
  if (starts.length < 2) return '';
  const buttons = starts.map((ts, i) => {
    const short = esc(formatDayShort(ts));
    return `<button data-day="${i}" aria-label="${short}, ${formatWeekdayLong(ts)}">${short}</button>`;
  });
  return `<div class="controls" role="group" aria-label="${th('plan.jump')}">${buttons.join('')}</div>`;
}
function jumpTo(heading) {
  heading.scrollIntoView();
  focusInPlace(heading);
}

const longTalkRow = talk => talkRow(talk, {dated: true, note: th('plan.long')});
function leftoverList(title, leftover, plan, belongs) {
  const rows = leftover.filter(belongs).map(talk => {
    if (talk.min > ALL_DAY) return longTalkRow(talk);
    const blocking = [...angel.list, ...plan].filter(date => overlaps(date, talk));
    const titles = blocking.map(date => (date.shift ? tr('shift.one') + ' ' : '') + date.t).join('; ');
    return talkRow(talk, {dated: true, note: th('plan.clashes', {titles})});
  });
  return rows.length ? `<h2>${title}</h2><ul class="rows">${rows.join('')}</ul>` : '';
}

// ---- Der Plan altert ----

// Dann ist etwas im gezeigten Plan vorbei
let nextPlanChange = Infinity;
function findNextPlanChange(plan, leftover) {
  const planned = plan.map(talk => (rate(talk) ? end(talk) : talk.ts));
  const stale = loadedAt && !isStale() ? (loadedAt + STALE_MS) / 1000 : Infinity;
  return Math.min(closing, stale, ...planned, ...[...shiftsAhead(), ...leftover].map(end));
}
// Neu zeichnen, ohne dass die Stelle verrutscht und nicht mitten in einer Eingabe
function refreshPlan() {
  if ($('plan').hidden || now() < nextPlanChange || $('dialog').open) return;
  if (document.activeElement.matches('#plan :is(input, select, textarea)')) return;

  const main = $('main');
  const position = element => element.getBoundingClientRect().top;
  const visible = [...$('plan').querySelectorAll('[data-open]')]
    .filter(element => main.scrollTop > 0 && position(element) >= position(main))
    .map(element => ({selector: selectorFor(element), top: position(element)}));
  show();
  const anchor = visible.find(({selector}) => $('plan').querySelector(selector));
  if (anchor) main.scrollTop += position($('plan').querySelector(anchor.selector)) - anchor.top;
}

// ---- Bedienung ----

function rateInPlan(id, value) {
  const talk = byId[id] ?? openTalk; // im offenen Dialog kann der Vortrag inzwischen gestrichen sein
  const before = value >= 1 && chosenOverlaps();
  rateTalk(talk, value);
  $('dialog').close();
  show();
  const title = latest(talk).t;
  if (before && compareNewOverlaps(before, title, `[data-open="${CSS.escape(id)}"]`)) return;
  toast(tr('plan.titled', {action: ratingText(value), title}), {undoable: true});
}

let openTalk; // Vortrag im Dialog
function openTalkDialog(button) {
  openTalk = byId[button.dataset.open];
  const rating = rate(openTalk);
  const buttons = [-1, 0.5, 1, 2].map(
    value => `<button data-set="${value}" data-id="${esc(openTalk.id)}" aria-pressed="${rating === value}">
        ${icon(RATING_NAMES[value])}${esc(ratingText(value))}</button>`,
  );
  openDialog(
    `<article class="card"${tintAttribute(openTalk)}>
      ${talkDetails(openTalk, 'id="dialogTitle" autofocus')}
      <div class="buttons" role="group" aria-label="${th('deck.group')}">
        ${buttons.join('')}
        <button data-close>${th('talk.close')}</button>
      </div>
    </article>`,
    selectorFor(button),
  );
}

async function saveIcs() {
  const plan = currentPlan();
  const long = leftoverTalks(plan).filter(talk => rate(talk) >= 1);
  const chosen = [...plan.filter(talk => rate(talk) > 0), ...long].sort(byTime);
  if (!chosen.length) return toast(tr('plan.noneChosen'));
  const data = ics(chosen, option('lead'));
  const filename = '40c3-fahrplan.ics';
  if (PWA) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], {type: 'text/calendar'}));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    return;
  }
  try {
    const downloads = await window.claude?.use('downloads');
    if (!downloads) throw Error('Kein Download im Rahmen');
    await downloads.save({filename, data});
  } catch {
    toast(tr('plan.notSaved'));
  }
}

// ---- Erinnerungen ----

let reminded = readReminded(); // id + Beginn, damit eine Verlegung erneut erinnert
function readReminded() {
  try {
    return [...JSON.parse(readLocal(KEY + '-erinnert'))];
  } catch {
    return [];
  }
}
async function remind() {
  if (!talks.length || !option('lead')) return;
  const plan = currentPlan().filter(talk => !option('only') || rate(talk) > 0);
  const due = dueReminders([...plan, ...angel.list], option('lead'), now(), reminded);
  if (!due.length) return;
  reminded.push(...due.map(talk => talk.id + talk.ts));
  writeLocal(KEY + '-erinnert', JSON.stringify(reminded));
  stickyToast(due.map(talk => `${formatTime(talk.ts)} ${talk.room}: ${talk.t}`).join('\n'));

  if (!PWA || !('Notification' in self) || Notification.permission !== 'granted') return;
  const worker = await navigator.serviceWorker?.ready;
  for (const talk of due) {
    const title = `${formatTime(talk.ts)} ${talk.t}`;
    worker?.showNotification(title, {body: talk.room, tag: talk.id, icon: 'icon-192.png'});
  }
}
// Browser fragen nur direkt nach einer Bedienung
async function askForNotifications() {
  if (!option('lead') || !PWA || !('Notification' in self)) return;
  if (Notification.permission !== 'default') return;
  await Notification.requestPermission();
  if (!$('plan').hidden) show();
}

// ---- Engelschichten einfügen ----

async function pasteShifts() {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    $('engelBox').hidden = false;
    $('engelInput').focus();
    return toast(tr('shift.byHand'));
  }
  importShifts(text);
}
function importShifts(text) {
  try {
    const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1); // mit kopiertes Beiwerk stört nicht
    angel = {list: parseShifts(JSON.parse(json), tr('shift.untitled')), at: now()};
  } catch {
    return toast(tr('shift.invalid'));
  }
  $('engelBox').hidden = true;
  saveAngel();
  show();
  if (document.activeElement === document.body) $('engelPaste').focus();
  toast(tr('shift.blocked', {count: angel.list.length}));
}
function removeShifts() {
  angel = {list: []};
  saveAngel();
  show();
  toast(tr('shift.removed'));
}
