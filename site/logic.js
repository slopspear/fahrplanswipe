// Lernen und Planen, ohne DOM.
// Bewertungen: 2 = unbedingt, 1 = ja, .5 = vielleicht, -1 = nein, 0 = keine. Zeiten in Unix-Sekunden.
const WALK = 600; // Raumwechsel
const SOON = 6 * 3600;
const ALL_DAY = 240; // Minuten, ab hier gilt ein Termin als „zwischendurch hingehen“

const end = talk => talk.ts + talk.min * 60;
const byTime = (a, b) => a.ts - b.ts;
const fits = (a, b) => end(a) + (a.room === b.room ? 0 : WALK) <= b.ts;
const overlaps = (a, b) => !fits(a, b) && !fits(b, a);

// ---- Passung ----

const featureCache = new WeakMap();
function features(talk) {
  if (!featureCache.has(talk)) {
    featureCache.set(talk, [
      ...talk.tp.map(topic => ['T:' + topic, 1]),
      ...talk.kw.map(keyword => ['K:' + keyword, 0.6]),
      ...talk.who.map(person => ['W:' + person, 0.5]),
      ...(talk.track ? [['R:' + talk.track, 0.5]] : []),
      ['Y:' + talk.type, 0.3],
      ['L:' + talk.lang, 0.3],
    ]);
  }
  return featureCache.get(talk);
}

// Von Hand geschaltet: {'T:Thema' oder 'K:wort': 1 | -1} -> Regeln. Wörter zählen ab Wortanfang im ganzen Text.
function compileRules(switches) {
  return Object.entries(switches)
    .filter(([, value]) => value)
    .map(([key, value]) => {
      const name = key.slice(2);
      if (key[0] === 'T') return {key, value, hit: talk => talk.tp.includes(name)};
      const escaped = name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
      const word = new RegExp('(?<![\\p{L}\\p{N}])' + escaped, 'iu');
      const matches = talk =>
        talk.kw.some(keyword => keyword.toLowerCase() === name.toLowerCase()) ||
        [talk.t, talk.s, talk.d].some(text => word.test(text));
      return {key, value, hit: matches};
    });
}

// Ausgeschaltet wiegt schwerer als alles andere, eingeschaltet zieht kräftig
function manualScore(model, talk) {
  let score = 0;
  for (const rule of model.rules || []) if (rule.hit(talk)) score += rule.value > 0 ? 3 : -12;
  return score;
}

function probability(model, talk, manual = manualScore(model, talk)) {
  let score = (model._ || 0) + manual;
  for (const [key, weight] of features(talk)) score += (model[key] || 0) * weight;
  return 1 / (1 + Math.exp(-score));
}

// Logistische Regression mit L2, nach jeder Bewertung komplett neu gerechnet. rated: [[Vortrag, Bewertung], …]
function train(rated) {
  const model = {_: 0};
  for (let epoch = 0; epoch < 60; epoch++) {
    for (const [talk, value] of rated) {
      const target = value === 0.5 ? 0.6 : value > 0 ? 1 : 0;
      const importance = value === 0.5 ? 0.5 : value === 2 ? 2 : 1;
      const step = (target - probability(model, talk)) * importance * 0.12;
      model._ += step * 0.3;
      for (const [key, weight] of features(talk)) model[key] = (model[key] || 0) * 0.997 + step * weight;
    }
  }
  return model;
}

// Nächste Karte: passt vermutlich, oder ihr Thema wurde noch kaum gezeigt. Zuerst kommen die nächsten sechs Stunden
// mit offenen Vorträgen, jede fünfte Karte darf später liegen, wenn sie gut zu den Ja-Bewertungen passt
function nextCard(pool, model, rated, now = 0) {
  const until = Math.max(now, Math.min(...pool.map(talk => talk.ts))) + SOON;
  if (rated.length % 5 === 4 && rated.some(([, value]) => value >= 1)) {
    const later = pool.filter(talk => talk.ts > until && probability(model, talk) > 0.6);
    if (later.length) return later.reduce((a, b) => (probability(model, b) > probability(model, a) ? b : a));
  }

  const seen = {};
  for (const [talk] of rated) for (const topic of talk.tp) seen[topic] = (seen[topic] || 0) + 1;
  const rank = talk => {
    const novelty = talk.tp.length ? Math.max(...talk.tp.map(topic => 0.6 / Math.sqrt(1 + (seen[topic] || 0)))) : 0.1;
    // aus der ID abgeleitet, damit Gleichstände gemischt, aber immer gleich ausgehen
    const shuffle = (parseInt(talk.id.replace(/\W/g, '').slice(0, 4), 36) % 97) / 600;
    return probability(model, talk) + novelty + shuffle;
  };

  let best;
  let bestRank = -1;
  for (const talk of pool) {
    if (talk.ts > until) continue;
    const r = rank(talk);
    if (r > bestRank) [best, bestRank] = [talk, r];
  }
  return best;
}

// ---- Plan ----

// Ja zählt so viel, dass auch viele Vielleicht zusammen keins verdrängen. Vielleicht schlägt ebenso jede Zahl von
// Vorschlägen, darunter gehen Vorschläge mit eingeschaltetem Stichwort vor
function planValue(talk, rating, model, hurdle) {
  if (rating === 2) return 3300;
  if (rating === 1) return 1000;
  if (rating === 0.5) return 1;
  const manual = manualScore(model, talk);
  if (rating || manual < 0) return 0;
  const p = probability(model, talk, manual);
  if (manual > 0) return 0.05 + p / 100;
  return p > hurdle ? (p - hurdle + 0.01) / 100 : 0;
}

// Wertvollste Kette überschneidungsfreier Termine. slots: nach Beginn sortiert, {talk, value}
function bestChain(slots) {
  let last = null;
  slots.forEach((slot, i) => {
    slot.sum = slot.value;
    slot.prev = null;
    // Rückwärts, bis weiter vorn keine bessere Summe mehr kommen kann. Das spart fast alle Vergleiche
    for (let j = i - 1; j >= 0 && slots[j].highest + slot.value >= slot.sum; j--) {
      if (slots[j].sum + slot.value >= slot.sum && fits(slots[j].talk, slot.talk)) {
        slot.sum = slots[j].sum + slot.value;
        slot.prev = slots[j];
      }
    }
    slot.highest = Math.max(slot.sum, slots[i - 1]?.highest ?? 0);
    if (!last || slot.sum > last.sum) last = slot;
  });
  const chain = [];
  for (let slot = last; slot; slot = slot.prev) chain.unshift(slot);
  return chain;
}

// Überschneidungsfreie Auswahl mit höchstem Gesamtwert, jeder Titel höchstens einmal
// hurdle: ab welcher Passung (0 bis 1) ein unbewerteter Vortrag eine Lücke füllen darf
// blocks: feste Termine (Engelschichten), neben denen samt Raumwechsel nichts liegen darf
function plan(talks, rate, model, hurdle = 0.5, blocks = []) {
  const slots = talks
    .filter(talk => talk.min <= ALL_DAY && !blocks.some(block => overlaps(block, talk)))
    .map(talk => ({talk, value: planValue(talk, rate(talk), model, hurdle)}))
    .filter(slot => slot.value > 0)
    .sort((a, b) => byTime(a.talk, b.talk));
  const total = chain => chain.reduce((sum, slot) => sum + slot.value, 0);
  const sameTitle = (a, b) => a.talk.t === b.talk.t;
  let best = null;
  let budget = 60; // shortcut: höchstens 60 Durchgänge, reicht für die üblichen Wiederholungstermine

  const search = candidates => {
    budget--;
    const chain = bestChain(candidates);
    if (best && total(chain) <= total(best)) return;
    const twice = chain.filter(a => chain.some(b => b !== a && sameTitle(a, b)));
    if (!twice.length) {
      best = chain;
      return;
    }
    // Titel doppelt im Plan: bei eigener Wahl ausprobieren, auf welchen Termin man besser verzichtet,
    // sonst den späteren streichen
    const own = twice.find(slot => slot.value >= 1);
    if (own && budget > 0) {
      const pair = twice.filter(slot => sameTitle(slot, own)).slice(0, 2);
      for (const dropped of pair) search(candidates.filter(slot => slot !== dropped));
    } else {
      const repeats = twice.filter(slot => twice.find(other => sameTitle(other, slot)) !== slot);
      search(candidates.filter(slot => !repeats.includes(slot)));
    }
  };
  search(slots);
  return best.map(slot => slot.talk);
}

// Plan mit allem, was gewählt ist (ab 1): Was nicht überschneidungsfrei hineinpasst, kommt trotzdem dazu,
// Lückenfüller weichen aus
function agenda(talks, rate, model, hurdle, blocks = []) {
  const planned = plan(talks, rate, model, hurdle, blocks);
  const titles = new Set(planned.map(talk => talk.t));
  const missing = new Map(); // Titel -> Termine
  for (const talk of talks) {
    if (rate(talk) < 1 || talk.min > ALL_DAY || titles.has(talk.t)) continue;
    missing.set(talk.t, [...(missing.get(talk.t) || []), talk]);
  }
  if (!missing.size) return planned;

  const chosen = planned.filter(talk => rate(talk) >= 1);
  for (const dates of missing.values()) {
    const conflicts = talk => [...chosen, ...blocks].filter(other => overlaps(other, talk)).length;
    chosen.push(dates.reduce((a, b) => (conflicts(b) < conflicts(a) ? b : a)));
  }
  const open = talks.filter(talk => rate(talk) < 1);
  return [...chosen, ...plan(open, rate, model, hurdle, [...blocks, ...chosen])].sort(byTime);
}

// Nach Beginn sortierte Termine zu Gruppen zusammenfassen, die sich untereinander überschneiden
function groupOverlaps(talks) {
  const groups = [];
  for (const talk of talks) {
    const first = groups.findIndex(group => group.some(other => overlaps(other, talk)));
    // Ein langer Termin kann mehrere bisher getrennte Gruppen verbinden
    const joined = first < 0 ? [] : groups.splice(first).flat();
    groups.push([...joined, talk]);
  }
  return groups;
}

// ---- Bewertungen {titel: [wert, zeit in ms, id]}, Schalter liegen als '#…' daneben ----

// Bewertungen bei umbenannten Vorträgen über die ID auf den neuen Titel übertragen
function followRenames(votes, byTitle, byId) {
  const result = {};
  for (const [title, [value, time, id]] of Object.entries(votes)) {
    const current = byTitle[title] ? title : (byId[id]?.t ?? title);
    if (result[current] && time <= result[current][1]) continue;
    result[current] = [value, time, byTitle[current]?.[0].id ?? id];
  }
  return result;
}

// Das Neuere gewinnt
function mergeVotes(a, b) {
  const result = {...a};
  for (const key in b) if (!result[key] || b[key][1] > result[key][1]) result[key] = b[key];
  return result;
}

// Nur wohlgeformte Einträge durchlassen. Zeiten aus der Zukunft gelten als jetzt, sonst ließe sich so ein Eintrag
// nie wieder ändern
function cleanVotes(data, now = Date.now()) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const validValue = (key, value) =>
    key[0] === '#' ? value >= -1 && value <= 100 : [-1, 0, 0.5, 1, 2].includes(value);
  return Object.fromEntries(
    Object.entries(data)
      .filter(([key, entry]) => Array.isArray(entry) && validValue(key, entry[0]) && Number.isFinite(entry[1]))
      .map(([key, [value, time, ...rest]]) => [key, [value, Math.min(time, now), ...rest]]),
  );
}

// ---- Fahrplan, Schichten, Kalender, Erinnerungen ----

// Ist das ein vollständiger Fahrplan im heutigen Format?
function isCompleteSchedule(talks) {
  const isString = value => typeof value === 'string';
  return (
    Array.isArray(talks) &&
    talks.length >= 100 &&
    talks.every(
      talk =>
        talk &&
        [talk.id, talk.t, talk.s, talk.d, talk.room, talk.url, talk.lang].every(isString) &&
        [talk.ts, talk.min].every(Number.isFinite) &&
        [talk.who, talk.tp, talk.kw, talk.langs, talk.into].every(Array.isArray),
    )
  );
}

// Alle Wörter müssen in Titel, Untertitel, Personen oder Raum vorkommen, Akzente und Großschreibung zählen nicht
function searchTalks(talks, text) {
  const simplify = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = simplify(text).split(/\s+/).filter(Boolean);
  return talks.filter(talk => {
    const searched = simplify([talk.t, talk.s, ...talk.who, talk.room].join(' '));
    return words.every(word => searched.includes(word));
  });
}

// Schichten aus dem JSON-Export des Engelsystems (/shifts-json-export). Wirft, wenn es keiner ist.
function parseShifts(list, untitled = 'Schicht') {
  if (!Array.isArray(list)) throw Error('Kein Schichtexport');
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const shifts = list.flatMap(entry => {
    const start = Date.parse(entry?.start_date) / 1000;
    const stop = Date.parse(entry?.end_date) / 1000;
    if (!(stop > start)) return [];
    const names = new Set([text(entry.shifttype_name), text(entry.title)].filter(Boolean));
    return {
      id: 'engel-' + entry.SID,
      t: [...names].join(': ') || untitled,
      ts: start,
      min: (stop - start) / 60,
      room: text(entry.Name),
      url: text(entry.link),
      shift: true,
    };
  });
  if (list.length && !shifts.length) throw Error('Kein Schichtexport');
  return shifts.sort(byTime);
}

// Kalenderdatei mit Alarm; gleiche UID, damit ein erneuter Import aktualisiert statt verdoppelt
function ics(talks, lead) {
  const date = ts => new Date(ts * 1000).toISOString().replace(/[-:]|\.\d+/g, '');
  const text = value => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const alarm = talk => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + text(talk.t),
    `TRIGGER:-PT${lead}M`,
    'END:VALARM',
  ];
  const event = talk => [
    'BEGIN:VEVENT',
    'UID:' + talk.id,
    'DTSTAMP:' + date(Date.now() / 1000),
    'DTSTART:' + date(talk.ts),
    'DTEND:' + date(end(talk)),
    'SUMMARY:' + text(talk.t),
    'LOCATION:' + text(talk.room),
    ...(talk.url ? ['URL:' + talk.url] : []),
    ...(lead ? alarm(talk) : []),
    'END:VEVENT',
  ];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fahrplan-Swipe//DE', ...talks.flatMap(event)];
  // RFC 5545 erlaubt höchstens 75 Byte je Zeile, 35 Zeichen bleiben auch mit Umlauten darunter
  const fold = line => line.replace(/(.{35})(?=.)/gu, '$1\r\n ');
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

// Was jetzt zu melden ist. lead: Vorlauf in Minuten, done: schon Gemeldetes als id + ts
function dueReminders(talks, lead, now, done) {
  if (!lead) return [];
  return talks.filter(talk => talk.ts > now && talk.ts - lead * 60 <= now && !done.includes(talk.id + talk.ts));
}

if (typeof module !== 'undefined') {
  module.exports = {
    agenda,
    cleanVotes,
    compileRules,
    dueReminders,
    fits,
    followRenames,
    groupOverlaps,
    ics,
    isCompleteSchedule,
    mergeVotes,
    nextCard,
    overlaps,
    parseShifts,
    plan,
    probability,
    searchTalks,
    train,
  };
}
