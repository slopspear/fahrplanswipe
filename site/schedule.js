// Fahrplan laden. Als eigene Website holt die App ihn beim ersten Öffnen und danach während des Kongresses alle zwei
// Stunden vom CCC und hebt ihn auf dem Gerät auf. Im Rahmen eines anderen Dienstes sind fremde Abrufe gesperrt, dort
// liegt er als talks.json daneben
const SCHEDULE_URL = 'https://api.events.ccc.de/congress/2026/schedule.json';
const REFRESH_MS = 2 * 3600 * 1000;
const STALE_MS = 3 * 3600 * 1000; // dann sind mehrere Abrufe gescheitert

let fetching = false;
let loadedAt = 0; // Stand des Fahrplans in Millisekunden, 0 heißt unbekannt
let failures = 0;
let nextFetch = 0;
const isStale = () => loadedAt > 0 && !isOver() && Date.now() - loadedAt > STALE_MS;

function setTalks(list, time = 0) {
  const first = !talks.length;
  loadedAt = time;
  talks = list;
  byId = Object.create(null);
  byTitle = Object.create(null);
  for (const talk of talks) {
    byId[talk.id] = talk;
    (byTitle[talk.t] ??= []).push(talk);
  }
  closing = Math.max(...talks.map(end));
  votes = followRenames(votes, byTitle, byId);
  save();
  learn();
  if (first || $('swipen').hidden) show();
  else refreshCard();
}

// ---- Speicher auf dem Gerät ----

const openStore = () => caches.open('fahrplan');

// Gespeicherter Stand mit Zeit, wenn er neuer ist als after. Ein unbrauchbarer wird gelöscht
async function readStored(after = 0) {
  const store = await openStore();
  const response = await store.match('stand');
  const time = +response?.headers.get('x-time');
  if (!response || time <= after) return;
  try {
    const list = await response.json();
    if (isCompleteSchedule(list)) return {list, time};
  } catch {}
  await store.delete('stand');
}
async function writeStored(list, time) {
  try {
    const store = await openStore();
    await store.put('stand', new Response(JSON.stringify(list), {headers: {'x-time': time}}));
  } catch (e) {
    console.warn('Fahrplan nicht gespeichert', e);
  }
}

// ---- Laden und auffrischen ----

async function loadTalks() {
  if (!PWA) return setTalks(await fetchJson('talks.json'));
  if (!(await loadStored())) await fetchTalks();
}
async function loadStored() {
  try {
    const stored = await readStored();
    if (stored) setTalks(stored.list, stored.time);
    return !!stored;
  } catch (e) {
    console.warn('Gespeicherter Fahrplan nicht nutzbar', e);
    return false;
  }
}
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(response.status);
  return response.json();
}

async function refreshTalks() {
  if (!PWA || isOver() || fetching || !navigator.onLine) return;
  if (document.hidden && !option('lead')) return; // schont die Schnittstelle des CCC
  fetching = true;
  try {
    const stored = await readStored(loadedAt).catch(() => null);
    if (stored) setTalks(stored.list, stored.time); // ein anderer Tab war schneller
    const isFresh = Math.abs(Date.now() - loadedAt) < REFRESH_MS;
    if (!isFresh && Date.now() >= nextFetch) await fetchTalks();
  } catch (e) {
    console.warn('Fahrplan nicht aktualisiert', e);
  } finally {
    fetching = false;
  }
}
async function fetchTalks() {
  // Nach Fehlern 1, 2, 4 … Minuten warten, höchstens zwei Stunden
  nextFetch = Date.now() + Math.min(REFRESH_MS, 60000 * 2 ** failures++);
  const list = await buildTalks(await fetchJson(SCHEDULE_URL));
  // Fehlt plötzlich ein Zehntel, ist eher die Quelle gestört als der Kongress abgesagt
  if (!isCompleteSchedule(list) || list.length < talks.length * 0.9) throw Error('unvollständig');
  setTalks(list, Date.now());
  failures = 0;
  await writeStored(list, loadedAt);
}

// ---- Verlegte Vorträge ----

// Zuletzt gesehene Termine der gewählten Vorträge: {id: {ts, room, before: {ts, room}}}, nur auf diesem Gerät
let knownDates = readKnownDates();
function readKnownDates() {
  try {
    return JSON.parse(readLocal(KEY + '-termine')) || {};
  } catch {
    return {};
  }
}
function trackDates() {
  const chosen = Object.keys(votes)
    .filter(title => votes[title][0] >= 1)
    .flatMap(title => byTitle[title] || []);
  const dates = {};
  const moved = [];
  for (const talk of chosen) {
    const {id, ts, room} = talk;
    const known = knownDates[id];
    if (known?.ts === ts && known.room === room) {
      dates[id] = known;
      continue;
    }
    dates[id] = {ts, room, before: known && {ts: known.ts, room: known.room}};
    if (known && end(talk) > now()) moved.push(talk);
  }
  knownDates = dates;
  writeLocal(KEY + '-termine', JSON.stringify(dates));
  if (moved.length) announceMoved(moved);
}
const formatWhen = ts => `${formatDayShort(ts)} ${formatTime(ts)}`;
function announceMoved(moved) {
  const lines = moved.slice(0, 3).map(({t, ts, room}) => tr('moved.now', {title: t, when: formatWhen(ts), room}));
  if (moved.length > 3) lines.push(tr('talk.more', {n: moved.length - 3}));
  stickyToast(lines.join('\n'));
}
function movedNote(talk) {
  const before = knownDates[talk.id]?.before;
  return before ? th('moved.before', {when: formatWhen(before.ts), room: before.room}) : '';
}
