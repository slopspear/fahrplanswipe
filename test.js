// Tests ohne Browser: Lernen, Planen, Aufbereitung des Fahrplans, Übersetzungen, Auslieferung
const assert = require('assert');
const {execFileSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logic = require('./site/logic.js');
const {KEYWORDS, TOPICS, buildTalks, stripMarkdown} = require('./site/build.js');
const {talks, isReal} = require('./tests/lib/schedule.js');

const test = async (name, run) => {
  try {
    await run();
    console.log('ok  ', name);
  } catch (e) {
    console.log('FEHL', name);
    console.error(e);
    process.exitCode = 1;
  }
};
const hasTopic = topic => talk => talk.tp.includes(topic);
const ids = list => list.map(talk => talk.id);
const titles = list => list.map(talk => talk.t);
const random = max => Math.floor(Math.random() * max);

// Künstlicher Vortrag: hour in Stunden seit 1970, min in Minuten
const EMPTY = {s: '', d: '', url: '', tp: [], kw: [], who: [], track: '', type: '', lang: '', langs: [], into: []};
const talk = (id, hour, min, extra) => ({...EMPTY, id, t: id, ts: hour * 3600, min, room: 'r', ...extra});
const text = extra => talk('x', 1, 30, {t: '', ...extra});
const rules = switches => ({rules: logic.compileRules(switches)});

// Wer Sicherheit mag und Musik nicht
const security = talks.filter(hasTopic('IT-Sicherheit'));
const music = talks.filter(talk => hasTopic('Musik & Performance')(talk) && !hasTopic('IT-Sicherheit')(talk));
const rated = [...security.slice(0, 12).map(talk => [talk, 1]), ...music.slice(0, 12).map(talk => [talk, -1])];
const model = logic.train(rated);
const ratings = new Map(rated.map(([talk, value]) => [talk.t, value]));
const must = security.find(talk => !ratings.has(talk.t) && talk.min <= 240);
ratings.set(must.t, 2);
const rate = talk => ratings.get(talk.t) || 0;

const angelShift = {
  id: 9,
  SID: 7,
  name: 'Bar',
  shifttype_name: 'Bar',
  title: 'Spätschicht',
  Name: 'Foyer',
  start: 36000,
  end: 39600,
  start_date: '1970-01-01T11:00:00+01:00',
  end_date: '1970-01-01T12:00:00+01:00',
  link: 'https://e/s',
};
const block = {
  id: 'engel-7',
  t: 'Bar: Spätschicht',
  ts: 36000,
  min: 60,
  room: 'Foyer',
  url: 'https://e/s',
  shift: true,
};

async function main() {
  await test('Lernen: Unbekanntes wird passend eingeschätzt', () => {
    const average = list => list.reduce((sum, talk) => sum + logic.probability(model, talk), 0) / list.length;
    assert(average(security.slice(12)) > average(music.slice(12)) + 0.3);
    const [first] = talks;
    const liked = value => logic.probability(logic.train([[first, value]]), first);
    assert(liked(0.5) < liked(1), 'Vielleicht zieht schwächer als Ja');
  });

  await test('Schalter: Stichwörter ab Wortanfang, Aus schlägt An', () => {
    const switched = rules({'K:c++': 1, 'K:wurst': -1, 'T:Raumfahrt': 1, 'K:egal': 0});
    assert(logic.probability(switched, text({t: 'Modernes C++'})) > 0.9);
    assert(logic.probability(switched, text({t: 'C++ mit Wurst'})) < 0.01);
    assert.equal(logic.probability(switched, text({t: 'Bratwurst'})), 0.5);
    assert(logic.probability(switched, text({tp: ['Raumfahrt']})) > 0.9);
    assert(logic.compileRules({'K:hip-hop': 1})[0].hit(text({t: 'Hip-Hop Abend'})));
    assert(logic.compileRules({'K:löten': 1})[0].hit(text({kw: ['Löten']})));
    const words = new Set([...talks.flatMap(talk => talk.kw), 'r&b', '<x>', 'a(b', '[', '\\', 'z-wave']);
    for (const word of words) assert.doesNotThrow(() => logic.compileRules({['K:' + word]: 1}), word);
  });

  await test('Plan: überschneidungsfrei, jeder Titel einmal, kein Nein', () => {
    const plan = logic.plan(talks, rate, model);
    assert(plan.length > 5 && titles(plan).includes(must.t));
    plan.forEach((talk, i) => {
      assert(!i || logic.fits(plan[i - 1], talk));
      assert(rate(talk) !== -1);
    });
    assert.equal(new Set(titles(plan)).size, plan.length);
    assert.deepEqual(
      logic.plan(talks, () => 0, logic.train([])),
      [],
    );
  });

  await test('Plan: Ja schlägt viele Vielleicht', () => {
    const yes = talk('ja', 10, 180);
    const maybes = [0, 1, 2, 3, 4, 5].map(i => talk('v' + i, 10 + i / 2, 30));
    const plan = logic.plan([yes, ...maybes, talk('solo', 14, 30)], talk => (talk === yes ? 1 : 0.5), {});
    assert.deepEqual(ids(plan), ['ja', 'solo']);
  });

  await test('Plan: eingeschaltetes Stichwort geht vor', () => {
    const wanted = talk('mitte', 10, 120, {t: 'Wunsch'});
    const others = [0, 1, 2].map(i => talk('n' + i, 10 + i * 0.7, 25));
    const plan = logic.plan([wanted, ...others], () => 0, {_: 2, ...rules({'K:wunsch': 1})});
    assert.deepEqual(ids(plan), ['mitte']);
  });

  await test('Plan: Wiederholungstermine weichen aus', () => {
    const early = talk('a1', 10, 60, {t: 'A'});
    const late = talk('a2', 14, 60, {t: 'A'});
    const plan = other => titles(logic.plan([early, late, other], () => 1, {}));
    assert.deepEqual(plan(talk('z', 10, 60, {t: 'Z'})), ['Z', 'A']);
    assert.deepEqual(plan(talk('b1', 14, 60, {t: 'B'})), ['A', 'B']);
  });

  await test('Plan: Hürde gilt nur für Vorschläge', () => {
    const list = [talk('h1', 10, 30), talk('h2', 12, 30)];
    const sixtyPercent = {_: 0.4};
    const count = (value, hurdle) => logic.plan(list, () => value, sixtyPercent, hurdle).length;
    assert.deepEqual(
      [0.5, 0.55, 0.6, 0.9].map(hurdle => count(0, hurdle)),
      [2, 2, 0, 0],
    );
    assert.equal(count(0), 2);
    assert.equal(count(1, 0.95), 2);
    const wanted = [talk('h1', 10, 30, {t: 'Wunsch'})];
    assert.equal(logic.plan(wanted, () => 0, rules({'K:wunsch': 1}), 0.99).length, 1);
  });

  await test('24 Plan: Aufwand wächst nicht quadratisch', () => {
    let reads = 0;
    const list = Array.from({length: 2000}, (_, i) => ({
      ...talk('p' + i, i / 4, 30),
      get room() {
        reads++;
        return 'r' + (i % 9);
      },
    }));
    logic.plan(list, () => 1, {});
    assert(reads < list.length * 100, `${reads} Zugriffe`); // jeder mit jedem wären 4 Millionen
  });

  await test('Engelschichten: Export lesen', () => {
    assert.deepEqual(logic.parseShifts([angelShift]), [block]);
    assert.deepEqual(logic.parseShifts([]), []);
    const invalid = [null, {}, 'x', [{}], {message: 'Forbidden'}, [{...angelShift, start_date: 'x'}]];
    for (const data of invalid) assert.throws(() => logic.parseShifts(data));
  });

  await test('Engelschichten: Blocken samt Raumwechsel', () => {
    const isPlanned = (hour, min, room = 'r') => {
      const single = talk('u', hour + min / 60, 30, {room});
      return logic.plan([single], () => 2, {}, 0.5, [block]).length === 1;
    };
    assert(isPlanned(9, 20));
    assert(!isPlanned(9, 25));
    assert(!isPlanned(10, 15));
    assert(!isPlanned(11, 5));
    assert(isPlanned(11, 10));
    assert(isPlanned(9, 30, 'Foyer'), 'gleicher Raum');
    assert(isPlanned(11, 0, 'Foyer'), 'gleicher Raum');

    const plan = logic.plan(talks, rate, model);
    const blocks = plan.slice(0, 3).map(talk => ({...talk, room: 'Schicht'}));
    const rest = logic.plan(talks, rate, model, 0.5, blocks);
    const end = talk => talk.ts + talk.min * 60;
    const isClear = (talk, block) => talk.ts >= end(block) + 600 || end(talk) + 600 <= block.ts;
    assert(rest.length && rest.every(talk => blocks.every(block => isClear(talk, block))));
  });

  // Gewähltes steht immer im Plan, Lückenfüller weichen aus, Überschneidungen bilden Gruppen
  const a = talk('A', 10, 60);
  const b = talk('B', 10.5, 60, {room: 's'});
  const c = talk('C', 11.75, 30, {room: 't'});
  await test('Agenda: Gewähltes bleibt, Lückenfüller weichen aus', () => {
    const values = {A: 1, B: 2, C: 1, F: 0.5, G: 0.5};
    const list = [a, b, c, talk('F', 11, 30, {room: 'u'}), talk('G', 13, 30, {room: 'u'})];
    const valueOf = talk => values[talk.t] || 0;
    const agenda = logic.agenda(list, valueOf, {}, 0);
    assert.deepEqual(titles(agenda), ['A', 'B', 'C', 'G']);
    assert.deepEqual(
      logic.groupOverlaps(agenda).map(group => titles(group).join('')),
      ['AB', 'C', 'G'],
    );
    const repeat = talk('B2', 20, 60, {t: 'B'});
    assert.deepEqual(ids(logic.agenda([a, b, repeat], valueOf, {}, 0)), ['A', 'B2'], 'Wiederholung löst es');
  });

  await test('Gruppen: ein Termin verbindet zwei getrennte', () => {
    assert.deepEqual(logic.groupOverlaps([]), []);
    const bridge = talk('c', 11 + 1 / 12, 30, {room: 's'});
    assert.equal(logic.groupOverlaps([talk('a', 10, 60), talk('b', 11, 60), bridge]).length, 1);
    const sizes = logic.groupOverlaps([a, b, {...c, ts: 11.5 * 3600}]).map(group => group.length);
    assert.deepEqual(sizes, [3]);
  });

  await test('Agenda: 300 Zufallspläne', () => {
    for (let n = 0; n < 300; n++) {
      const list = Array.from({length: 9}, (_, i) =>
        talk('z' + i, 9 + random(20) / 4, 15 + 15 * random(5), {t: 'z' + (i % 7), room: 'r' + (i % 3)}),
      );
      const values = Object.fromEntries(list.map(talk => [talk.t, [0, 0.5, 1, 2][random(4)]]));
      const agenda = logic.agenda(list, talk => values[talk.t], {}, 0, [block]);
      const groups = logic.groupOverlaps(agenda);
      for (const title in values) {
        if (values[title] >= 1) assert.equal(titles(agenda).filter(t => t === title).length, 1);
      }
      assert.equal(new Set(titles(agenda)).size, agenda.length);
      assert.deepEqual(groups.flat(), agenda);
      for (const talk of agenda) {
        for (const other of [...agenda, block]) {
          if (other === talk || !logic.overlaps(talk, other)) continue;
          const isShift = other === block;
          assert(values[talk.t] >= 1 && (isShift || values[other.t] >= 1), 'nur Gewähltes überschneidet sich');
          if (!isShift) assert(groups.some(group => group.includes(talk) && group.includes(other)));
        }
      }
    }
  });

  await test('Bewertungen: zusammenführen und Umbenennungen folgen', () => {
    assert.deepEqual(logic.mergeVotes({x: [1, 5]}, {x: [-1, 9], y: [0, 1]}), {x: [-1, 9], y: [0, 1]});
    const renamed = {id: 'a', t: 'Neu'};
    const votes = {Alt: [2, 5, 'a'], Weg: [1, 3, 'z']};
    const followed = logic.followRenames(votes, {Neu: [renamed]}, {a: renamed});
    assert.deepEqual(followed, {Neu: [2, 5, 'a'], Weg: [1, 3, 'z']});
  });

  await test('23 Bewertungen: Unsinn fällt weg, Zukunft gilt als jetzt', () => {
    assert.deepEqual(logic.cleanVotes({a: 5, b: [1, 2], c: null}), {b: [1, 2]});
    for (const data of [[1], [], null, 'x', {x: []}, {x: [3, 1]}, {x: ['1', 1]}, {x: [1]}, {'#lead': [1e9, 1]}]) {
      assert.deepEqual(logic.cleanVotes(data), {}, JSON.stringify(data));
    }
    const valid = {x: [0.5, 1, 'id'], y: [0, 2], '#lead': [60, 3], '#hurdle': [95, 3], '#K:wort': [-1, 3]};
    assert.deepEqual(logic.cleanVotes(valid), valid);
    assert.deepEqual(logic.cleanVotes({x: [1, 500, 'id']}, 100), {x: [1, 100, 'id']});
  });

  await test('Kalender: maskiert, höchstens 75 Byte je Zeile', () => {
    const file = logic.ics([text({t: 'A, B; ' + 'ü'.repeat(60), url: 'https://x'})], 15);
    assert(file.includes('TRIGGER:-PT15M') && file.includes('A\\, B\\;'));
    assert(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  });

  await test('Erinnerungen: nur im Vorlauf und nur einmal', () => {
    const talk = {id: 'q', ts: 1000};
    const isDue = (now, done = []) => logic.dueReminders([talk], 5, now, done).length === 1;
    assert(!isDue(699));
    assert(isDue(700));
    assert(!isDue(1000));
    assert(!isDue(800, ['q1000']));
  });

  await test('Fahrplan: unvollständige Daten werden erkannt', () => {
    assert(logic.isCompleteSchedule(talks));
    const invalid = [
      null,
      {},
      [],
      talks.slice(0, 99),
      [...talks, null],
      talks.map(({kw, ...talk}) => talk),
      talks.map(({tp, ...talk}) => talk),
      talks.map(({into, ...talk}) => talk),
      [...talks, {...talks[0], ts: NaN}],
    ];
    for (const list of invalid) assert(!logic.isCompleteSchedule(list));
  });

  await test('Sprachen: mehrere gesprochene, Übersetzung, keine Aufzeichnung', async () => {
    const event = {id: 'a', title: 'T', date: '2026-12-27T10:00:00Z', duration: '1:00'};
    const read = async extra => {
      const [talk] = await buildTalks({conference: {days: [{rooms: {r: [{...event, ...extra}]}}]}});
      return [talk.lang, talk.langs.join(), talk.into.join(), talk.norec];
    };
    assert.deepEqual(await read({language: 'de, en'}), ['de', 'de,en', '', false]);
    const interpreted = {language: 'en', interpretations: ['de', 'pt-BR'], do_not_record: true};
    assert.deepEqual(await read(interpreted), ['en', 'en', 'de,pt', true]);
    assert.deepEqual(await read({language: null, interpretations: null}), ['', '', '', false]);
  });

  await test('Suche: alle Wörter, ohne Akzente und Großschreibung, auch Person und Raum', () => {
    const list = [
      text({id: '1', t: 'Löten für alle', who: ['Zoë Test'], room: 'Saal 1'}),
      text({id: '2', t: 'Löten', room: 'Saal 2'}),
    ];
    const find = words => ids(logic.searchTalks(list, words)).join();
    assert.equal(find('LÖTEN'), '1,2');
    assert.equal(find('loten  zoe'), '1');
    assert.equal(find('saal 2'), '2');
    assert.equal(find('(.*'), '');
  });

  await test('Nächste Karte: erst die nächsten sechs Stunden, jede fünfte darf später liegen', () => {
    const start = talks[300].ts;
    const isSecurity = hasTopic('IT-Sicherheit');
    const seen = talks
      .filter(talk => isSecurity(talk) && talk.ts < start)
      .slice(0, 14)
      .map(talk => [talk, 1]);
    const pool = talks.filter(talk => talk.ts >= start);
    const isLater = talk => talk.ts > pool[0].ts + 6 * 3600;
    let later = 0;
    for (let i = 0; i < 40; i++) {
      const learned = logic.train(seen);
      const card = logic.nextCard(pool, learned, seen, start);
      if (isLater(card)) {
        later++;
        assert.equal(seen.length % 5, 4);
        assert(logic.probability(learned, card) > 0.6);
      }
      seen.push([card, isSecurity(card) ? 1 : -1]);
      pool.splice(pool.indexOf(card), 1);
    }
    assert(later >= 4 && later <= 8, 'eingestreut: ' + later);

    const onlyNo = talks.slice(0, 4).map(talk => [talk, -1]);
    assert(!isLater(logic.nextCard(pool, {}, onlyNo, start)));
    assert.equal(logic.nextCard([], {}, [], start), undefined);
    assert.equal(logic.nextCard([talks[900]], {}, [], talks[0].ts), talks[900]);
  });

  await test('Nächste Karte: anfangs viele verschiedene Themen', () => {
    const seen = [];
    for (let i = 0; i < 12; i++) {
      const pool = talks.filter(talk => !seen.some(([other]) => other === talk));
      seen.push([logic.nextCard(pool, {}, seen), -1]);
    }
    assert(new Set(seen.flatMap(([talk]) => talk.tp)).size >= 12);
  });

  // Sagt nur mit dem echten Fahrplan etwas aus
  await test('Schlagwörter: brauchbare Menge', () => {
    if (!isReal) return;
    const used = new Set(talks.flatMap(talk => talk.kw));
    assert(used.size > 80 && used.size < 200, 'Schlagwörter ' + used.size);
  });

  await test('Markdown wird reiner Text, Gendersterne, Unterstriche in Namen und Code bleiben', () => {
    const cases = [
      ['**Fett** und *kursiv*, _auch_', 'Fett und kursiv, auch'],
      ['### Easy read\nText #hashtag', 'Easy read\nText #hashtag'],
      ['a\n\n---\n\nb', 'a\n\nb'],
      ['* eins\n* zwei', '- eins\n- zwei'],
      ['Hacker*innen und Künstler*innen', 'Hacker*innen und Künstler*innen'],
      ['snake_case_name https://x.org/_a_/b', 'snake_case_name https://x.org/_a_/b'],
      ['\\* Fußnote \\_x\\_', '* Fußnote _x_'],
      ['`a_b*c*` und\n```js\n# **roh**\n```', 'a_b*c* und\n# **roh**\n'],
      ['[Seite](https://x.org)', 'Seite'],
      ['~~nicht~~ doch', '~~nicht~~ doch'],
      ['2 * 3 * 4', '2 * 3 * 4'],
      ['**a *b* c**', 'a b c'],
      ['', ''],
      [null, ''],
    ];
    for (const [input, expected] of cases) assert.equal(stripMarkdown(input), expected);
  });

  const event = {guid: 'g1', date: '2026-12-27T11:00:00+01:00', duration: '1:30', title: 'A &amp; B', language: 'de'};
  const schedule = events => ({schedule: {conference: {days: [{rooms: {Saal: events}}]}}});
  await test('12 Ungültige Zeichenverweise und Dauern brechen den Abruf nicht ab', async () => {
    const broken = {...event, guid: 'g2', title: '&#99999999; &#65;', duration: 'kurz'};
    const [first, second] = await buildTalks(schedule([event, broken]));
    assert.deepEqual([first.t, first.min, first.room], ['A & B', 90, 'Saal']);
    assert.deepEqual([second.t, second.min], ['&#99999999; A', 30]);
  });

  await test('Ein unbrauchbarer Termin hält die übrigen nicht auf', async () => {
    const unusable = [
      null,
      {},
      {...event, guid: 'g3', date: ''},
      {...event, guid: 'g4', title: null},
      {date: event.date},
    ];
    const warn = console.warn;
    console.warn = () => {};
    const list = await buildTalks(schedule([...unusable, event, {...event, guid: 'g5', persons: 5}]));
    console.warn = warn;
    assert.deepEqual(ids(list), ['g1']);
  });

  await test('build.js läuft allein, ohne die übrigen Dateien', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fahrplan-'));
    try {
      fs.copyFileSync('site/build.js', path.join(folder, 'build.js'));
      fs.writeFileSync(path.join(folder, 'schedule.json'), JSON.stringify(schedule([event])));
      const output = execFileSync('node', ['build.js', 'schedule.json', 'talks.json'], {cwd: folder, encoding: 'utf8'});
      assert.match(output, /^HASH [0-9a-f]{64} ANZAHL 1\n$/);
      assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'talks.json'), 'utf8'))[0].t, 'A & B');
    } finally {
      fs.rmSync(folder, {recursive: true});
    }
  });

  await test('Offline-Cache enthält alle Dateien der App', () => {
    const worker = fs.readFileSync('site/sw.js', 'utf8');
    const cached = eval(worker.match(/const FILES = (\[[^\]]*\])/)[1]);
    const notNeeded = name => name.endsWith('.txt') || ['index.html', 'locales', 'sw.js'].includes(name);
    const needed = fs.readdirSync('site').filter(name => !notNeeded(name));
    assert.deepEqual(cached.sort(), ['./', 'locales/index.json', ...needed].sort());
  });

  await test('Sprachen: Schlüssel, Platzhalter, Mehrzahlformen und Schlagwörter vollständig', checkLanguages);
}

function checkLanguages() {
  const flatten = (texts, prefix = '') =>
    Object.entries(texts).flatMap(([key, value]) =>
      typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
    );
  const withoutPlural = key => key.replace(/_(zero|one|two|few|many|other)$/, '');
  const placeholders = value =>
    [...value.matchAll(/{{(\w+)}}/g)]
      .map(match => match[1])
      .sort()
      .join();

  const languages = require('./site/locales/index.json');
  const expectedFiles = [...Object.keys(languages).map(code => code + '.json'), 'index.json'];
  assert.deepEqual(fs.readdirSync('site/locales').sort(), expectedFiles.sort());

  const sources = fs.readdirSync('site').filter(name => /\.(js|html)$/.test(name) && name !== 'i18next.min.js');
  const code = sources.map(name => fs.readFileSync('site/' + name, 'utf8')).join('\n');
  const used = [...code.matchAll(/\bt[rh]\('([\w.]+)'|data-i18n(?:-label)?="([\w.]+)"/g)]
    .map(match => match[1] || match[2])
    .filter(key => !key.endsWith('.')); // hier setzt der Code den Rest zusammen
  assert(used.length > 100);

  const german = new Map(
    flatten(require('./site/locales/de.json').ui).map(([key, value]) => [withoutPlural(key), placeholders(value)]),
  );
  for (const key of used) assert(german.has(key), 'Unbekannter Schlüssel ' + key);

  const tags = [...Object.keys(TOPICS), ...Object.keys(KEYWORDS)];
  assert(tags.length > 170);
  for (const language in languages) {
    const {ui, tags: translated = {}} = require(`./site/locales/${language}.json`);
    const texts = flatten(ui);
    const keys = new Set(texts.map(([key]) => key));
    assert.deepEqual([...new Set([...keys].map(withoutPlural))].sort(), [...german.keys()].sort(), language);
    const plurals = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
    for (const [key, value] of texts) {
      const base = withoutPlural(key);
      assert(value.trim(), `${language}: ${key} leer`);
      assert.equal(placeholders(value), german.get(base), `${language}: Platzhalter ${key}`);
      if (base === key) continue;
      for (const plural of plurals) assert(keys.has(`${base}_${plural}`), `${language}: ${base}_${plural} fehlt`);
    }
    const missing = language === 'de' ? [] : tags.filter(tag => !translated[tag]);
    assert.deepEqual(missing, [], `${language}: Schlagwörter ohne Übersetzung`);
    const unknown = Object.keys(translated).filter(tag => !tags.includes(tag));
    assert.deepEqual(unknown, [], `${language}: überflüssige Schlagwörter`);
  }
}

main();
