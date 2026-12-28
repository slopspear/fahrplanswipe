// Fahrplan für die Tests. Der echte gehört dem CCC und den Vortragenden und liegt deshalb nicht im Repository, hier
// entsteht ein erfundener mit ähnlichem Aufbau, bei jedem Lauf derselbe.
// Mit dem echten testen: curl -o schedule.json https://api.events.ccc.de/congress/2026/schedule.json
//                        SCHEDULE=schedule.json npm test
const {execFileSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FIRST = Date.parse('2026-12-27T10:00:00Z') / 1000;
const EVENTS_PER_DAY = [290, 380, 310, 105];
const ROOMS = Array.from({length: 40}, (_, i) => (i < 4 ? `Saal ${i + 1}` : `Werkraum ${i - 3}`));
const TRACKS = [
  'Hardware',
  'Science',
  'Security and Hacking',
  'Ethics, Society and Politics',
  'DJ-Set',
  'Entertainment',
];
const DURATIONS = [20, 25, 30, 40, 40, 45, 50, 55, 60, 60, 60, 80, 90, 120, 150, 180];

// Wörter, an denen build.js Themen und Schlagwörter erkennt: [Hauptwort, weitere]
const SUBJECTS = [
  ['Pentest', 'Exploit', 'Malware'],
  ['Firmware', 'Ghidra', 'Reverse Engineering'],
  ['Löten', 'Platine', 'ESP32'],
  ['Verschlüsselung', 'Kryptographie', 'Post-Quantum'],
  ['Machine Learning', 'LLMs', 'Deepfakes'],
  ['Datenschutz', 'Überwachung', 'Chatkontrolle'],
  ['Netzpolitik', 'Informationsfreiheit', 'Grundrechte'],
  ['Demokratie', 'Protest', 'Gesellschaft'],
  ['Queer', 'Feminismus', 'Gender'],
  ['Klima', 'Photovoltaik', 'Stromnetz'],
  ['Physik', 'Teleskop', 'Biologie'],
  ['Raumfahrt', 'Satelliten', 'Rakete'],
  ['Netzwerk', 'IPv6', 'Rechenzentrum'],
  ['Open Source', 'Linux', 'Python'],
  ['Meshtastic', 'Amateurfunk', 'Bluetooth'],
  ['Ausstellung', 'Literatur', 'Theater'],
  ['Synthesizer', 'Karaoke', 'Musik'],
  ['Demoscene', 'Retro', 'Nintendo'],
  ['Schule', 'Einsteiger', 'Kinder'],
  ['3D-Druck', 'Stricken', 'Lockpicking'],
  ['Journalismus', 'Fediverse', 'Podcast'],
  ['Medizin', 'Autismus', 'Yoga'],
  ['Fahrrad', 'Bahn', 'Verkehr'],
  ['Stammtisch', 'Vernetzung', 'Austausch'],
  ['Kochen', 'Kaffee', 'Vegan'],
];
const TITLES = {
  de: [
    (a, n) => `${a} für alle, Teil ${n}`,
    (a, n, b) => `Was ${a} mit ${b} zu tun hat (${n})`,
    (a, n, b) => `${n} Gründe für ${a}: Wie wir aus alten Fehlern beim Thema ${b} endlich etwas gelernt haben`,
  ],
  en: [
    (a, n) => `${a} for everyone, part ${n}`,
    (a, n, b) => `What ${a} and ${b} have in common (${n})`,
    (a, n, b) => `${n} reasons for ${a}: how we finally learned something from the old mistakes with ${b}`,
  ],
};
const SENTENCES = {
  de: [
    (a, b) => `Wir zeigen, wie ${a} im Alltag funktioniert und was dabei schiefgeht.`,
    (a, b) => `Danach geht es um ${b} und die Frage, warum das alles so lange gedauert hat.`,
    () => 'Bringt gerne eigene Beispiele mit, wir schauen sie uns dann in Ruhe an.',
    (a, b) => `Zum Schluss bauen wir aus ${a} und ${b} etwas Neues, das ihr mit nach Hause nehmen könnt.`,
    () => 'Der Vortrag ist für alle gedacht, die schon immer wissen wollten, was hinter den Kulissen passiert.',
  ],
  en: [
    (a, b) => `We show how ${a} works in everyday life and what goes wrong with it.`,
    (a, b) => `After that we look at ${b} and ask why all of this took so long.`,
    () => 'Bring your own examples and we will go through them together.',
    (a, b) => `At the end we combine ${a} and ${b} into something new for you to take home.`,
    () => 'This is for everyone who always wanted to know what happens behind the scenes.',
  ],
};

// Zufall mit festem Startwert (mulberry32)
function createRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const iso = ts => new Date(ts * 1000).toISOString();
const formatDuration = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

function inventEvents() {
  const random = createRandom(40);
  const pick = list => list[Math.floor(random() * list.length)];
  const chance = share => random() < share;
  const events = [];
  const add = event => {
    const number = events.length + 1;
    events.push({guid: `test-${String(number).padStart(4, '0')}`, url: `https://example.org/${number}`, ...event});
  };

  EVENTS_PER_DAY.forEach((count, day) => {
    for (let i = 0; i < count; i++) {
      const number = events.length + 1;
      const language = chance(0.45) ? 'en' : 'de';
      const subject = pick(SUBJECTS);
      const [first, second] = [pick(subject), pick(chance(0.6) ? subject : pick(SUBJECTS))];
      const sentences = Array.from({length: 2 + Math.floor(random() * 12)}, () => pick(SENTENCES[language]));
      const start = i === 0 ? 0 : Math.floor(random() * 62) * 900; // bis 2:30 Uhr am nächsten Morgen
      add({
        title: pick(TITLES[language])(first, number, second),
        subtitle: chance(0.3) ? `${first} & ${second}` : '',
        description: sentences.map(sentence => sentence(first, second)).join(chance(0.5) ? '\n\n' : ' '),
        date: iso(FIRST + day * 86400 + start),
        duration: formatDuration(pick(DURATIONS)),
        room: pick(ROOMS),
        track: chance(0.3) ? pick(TRACKS) : null,
        language: chance(0.04) ? null : chance(0.2) ? 'de, en' : language,
        interpretations: chance(0.25) ? [language === 'de' ? 'en' : 'de', 'fr'] : undefined,
        do_not_record: chance(0.3),
        persons: chance(0.6) ? [{name: `Person ${number}`}] : [],
      });
    }
  });

  // Dauerangebote, Wiederholungen und der letzte Termin
  for (let day = 0; day < 3; day++) {
    add({title: 'Offene Werkstatt', date: iso(FIRST + day * 86400), duration: '10:00', room: 'Halle', language: 'de'});
    add({title: 'Führung', date: iso(FIRST + day * 86400 + 7200), duration: '1:00', room: 'Eingang', language: 'de'});
  }
  add({title: 'Letzte Party', date: iso(FIRST + 3.5 * 86400), duration: '6:30', room: 'Halle', track: 'DJ-Set'});
  return events;
}

// Antwort der CCC-API mit diesen Terminen
function wrap(events) {
  const rooms = {};
  for (const {room, ...event} of events) (rooms[room] ??= []).push(event);
  return JSON.stringify({schedule: {conference: {days: [{rooms}]}}});
}
// Aus Vorträgen der App zurück ins Format der API
const apiSchedule = (list = talks) =>
  wrap(
    list.map(talk => ({
      guid: talk.id,
      title: talk.t,
      subtitle: talk.s,
      description: talk.d,
      date: iso(talk.ts),
      duration: formatDuration(talk.min),
      room: talk.room,
      track: talk.track,
      language: talk.langs.join(', '),
      interpretations: talk.into,
      do_not_record: talk.norec,
      persons: talk.who.map(name => ({name})),
      url: talk.url,
    })),
  );

const isReal = !!process.env.SCHEDULE;
function readTalks() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fahrplan-'));
  try {
    const source = isReal ? path.resolve(process.env.SCHEDULE) : path.join(folder, 'schedule.json');
    if (!isReal) fs.writeFileSync(source, wrap(inventEvents()));
    const target = path.join(folder, 'talks.json');
    execFileSync('node', [path.join(__dirname, '../../site/build.js'), source, target]);
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  } finally {
    fs.rmSync(folder, {recursive: true});
  }
}
const talks = readTalks();

module.exports = {apiSchedule, isReal, iso, talks};
