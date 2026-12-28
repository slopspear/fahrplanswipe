// Was die App sich merkt: Bewertungen, Schalter, gelerntes Modell, Engelschichten. Speichern und Abgleich
const KEY = 'c3-swipe-40c3';
const PWA = self === top; // im Rahmen eines anderen Dienstes sind Service Worker und fremde Abrufe gesperrt

let talks = [];
let byId = {};
let byTitle = {}; // Titel -> alle Termine
let learned = {}; // Gewichte aus den Bewertungen
let model = {_: 0}; // dasselbe samt Regeln der Schalter
let votes = parseVotes(readLocal(KEY));

const now = () => Date.now() / 1000;
// Mit dem letzten Termin endet der Kongress: keine Abrufe mehr, der Plan wird zum Rückblick
let closing = Infinity;
const isOver = () => now() >= closing;

function readLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeLocal(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function parseVotes(text) {
  try {
    return cleanVotes(JSON.parse(text));
  } catch {
    return {};
  }
}
const combineVotes = (mine, theirs) => followRenames(mergeVotes(mine, theirs), byTitle, byId);

// ---- Bewertungen und Schalter ----

const rate = talk => votes[talk.t]?.[0] || 0;
const ratedTalks = () =>
  Object.keys(votes)
    .filter(title => votes[title][0] && byTitle[title])
    .map(title => [byTitle[title][0], votes[title][0]]);

function vote(title, value, id) {
  votes[title] = [value, Date.now(), byTitle[title]?.[0].id ?? id];
  userChanged = true;
  save();
  learn();
}

// Schalter liegen als '#…' bei den Bewertungen und wandern so mit Abgleich und Übertragung mit
const option = key => votes['#' + key]?.[0] || 0;
function setOption(key, value) {
  votes['#' + key] = [value, Date.now()];
  userChanged = true;
  save();
}
function tagSwitches() {
  const keys = Object.keys(votes).filter(key => /^#[TK]:/.test(key) && votes[key][0]);
  return Object.fromEntries(keys.map(key => [key.slice(1), votes[key][0]]));
}
const hurdle = () => option('hurdle') || 50;

// Sprache der Vorträge: 0 noch nicht gefragt, 1 Deutsch, 2 Englisch, 3 beide. Eine Übersetzung zählt mit,
// ohne Sprachangabe passt ein Vortrag immer
const TALK_LANGUAGES = {1: 'de', 2: 'en'};
function inWantedLanguage(talk) {
  const wanted = TALK_LANGUAGES[option('lang')];
  return !wanted || !talk.langs.length || [...talk.langs, ...talk.into].includes(wanted);
}

function learn() {
  learned = train(ratedTalks());
  model = {...learned, rules: compileRules(tagSwitches())};
  trackDates();
}

// ---- Speichern und Abgleich ----

let saveTimer, saveFailed, saveWarned;
let userChanged = false;
let remote; // Dokument auf dem Server, sobald er einmal geantwortet hat
let pushing = false;

function save() {
  // Ein anderer Tab kann inzwischen bewertet haben, ohne dass sein Ereignis hier ankam
  votes = combineVotes(votes, parseVotes(readLocal(KEY)));
  saveFailed = !writeLocal(KEY, JSON.stringify(votes));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    push();
    warnIfUnsaved();
  }, 1200);
}
function warnIfUnsaved() {
  if (!saveFailed || !userChanged || remote || saveWarned || $('dialog').open) return;
  saveWarned = true;
  stickyToast(tr('saveError'));
}

async function push() {
  if (!remote) return;
  if (pushing) return save();
  pushing = true;
  try {
    await remote.set({votes: JSON.stringify(votes)});
  } catch (e) {
    console.warn('Abgleich fehlgeschlagen', e);
  }
  pushing = false;
}

let firstSyncDone; // vorher ist offen, ob die Vortragssprache schon auf einem anderen Gerät gewählt wurde
const firstSync = new Promise(resolve => (firstSyncDone = resolve));

async function sync() {
  const [db, user] = await Promise.all([window.claude?.use('db'), window.claude?.use('user')]);
  const id = await user?.id();
  if (!db || !id) return firstSyncDone();
  const doc = db.doc(`data/users/${id}/votes`);
  doc.onSnapshot(
    snapshot => {
      mergeSnapshot(doc, snapshot);
      firstSyncDone();
    },
    e => {
      firstSyncDone();
      console.warn('Abgleich nicht verfügbar', e);
    },
  );
}
function mergeSnapshot(doc, snapshot) {
  const data = snapshot.exists ? parseVotes(snapshot.data().votes) : {};
  const theirs = followRenames(data, byTitle, byId);
  const before = JSON.stringify(votes);
  votes = combineVotes(votes, theirs);
  if (JSON.stringify(votes) !== before) {
    writeLocal(KEY, JSON.stringify(votes));
    learn();
    show();
    if ($('ask') && option('lang')) $('dialog').close(); // auf einem anderen Gerät schon beantwortet
  }
  // Erst nach einer echten Antwort des Servers schreiben, sonst ginge ein neuerer Stand verloren
  if (snapshot.metadata?.fromCache) return;
  remote = doc;
  // Haben zwei Geräte gleichzeitig geschrieben, fehlt dem Server eine Hälfte: nachreichen
  if (JSON.stringify(mergeVotes(theirs, votes)) !== JSON.stringify(theirs)) save();
}

// ---- Engelschichten ----

// Von Hand aus dem Engelsystem kopiert, ein automatischer Abruf scheitert dort an fehlendem CORS
let angel = readAngel(); // {list, at}
saveAngel();

function readAngel() {
  try {
    const {at, list} = JSON.parse(readLocal(KEY + '-engel'));
    const isShift = o => [o.t, o.room].every(x => typeof x === 'string') && Number.isFinite(o.ts) && o.min > 0;
    return {
      at: +at || 0,
      list: list.filter(isShift).map(({id, t, ts, min, room, url}) => ({
        id: String(id),
        t,
        ts,
        min,
        room,
        url: String(url || ''),
        shift: true,
      })),
    };
  } catch {
    return {list: []};
  }
}
function saveAngel() {
  if (angel.at) return writeLocal(KEY + '-engel', JSON.stringify(angel));
  try {
    localStorage.removeItem(KEY + '-engel');
  } catch {}
}
