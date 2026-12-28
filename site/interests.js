// Interessen: Sprache, Themen und Schlagwörter schalten, Nein-Bewertungen ändern, Daten übertragen
const stateName = value => (value > 0 ? 'on' : value < 0 ? 'off' : 'auto');
const stateClass = value => (value ? stateName(value) : '');
const switchLabel = key => `${tagName(key.slice(2))}: ${tr('taste.' + stateName(option(key)))}`;

function drawInterests() {
  // Halb Getipptes übersteht das Neuzeichnen
  const typed = ['word', 'data'].map(id => [id, $(id)?.value || '']);
  $('interessen').innerHTML = [
    `<h1 tabindex="-1">${th('taste.title')}</h1>`,
    languageSettings(),
    `<p class="note">${th('taste.intro', {count: ratedTalks().length})}</p>`,
    ownKeywords(),
    `<h2>${th('taste.topics')}</h2><ul class="rows">${topicBars()}</ul>`,
    `<h2>${th('taste.pull')}</h2><ul class="tags">${learnedKeywords(1)}</ul>`,
    `<h2>${th('taste.push')}</h2><ul class="tags">${learnedKeywords(-1)}</ul>`,
    `<h2>${th('taste.rejected')}</h2>${rejectedTalks()}`,
    transferSection(),
    `<h2>${th('privacy.title')}</h2><p class="note">${th(PWA ? 'privacy.website' : 'privacy.frame')}</p>`,
    `<p class="note">${th('about')} <a href="https://events.ccc.de/congress/2026/hub/">events.ccc.de</a></p>`,
  ].join('');
  for (const [id, value] of typed) $(id).value = value;
}

function languageSettings() {
  const appLanguages = Object.entries(languages).map(([code, name]) => {
    const selected = code === language ? ' selected' : '';
    return `<option value="${esc(code)}" lang="${esc(code)}"${selected}>${esc(name)}</option>`;
  });
  const talkLanguages = [3, 1, 2].map(value => {
    const selected = value === (option('lang') || 3) ? ' selected' : '';
    return `<option value="${value}"${selected}>${th('talkLang.' + value)}</option>`;
  });
  // Auch wer die eingestellte Sprache nicht versteht, soll die Auswahl finden
  const hint = language === 'en' ? '' : '<span lang="en">Language</span> / ';
  return `<div class="controls">
      <label for="lang">${hint}${th('language')}</label>
      <select id="lang">${appLanguages.join('')}</select>
    </div>
    <div class="controls">
      <label for="talkLang">${th('talkLang.label')}</label>
      <select id="talkLang" aria-describedby="talkLangNote">${talkLanguages.join('')}</select>
    </div>
    <p class="note" id="talkLangNote">${th('talkLang.note')}</p>`;
}

const keywordChip = key =>
  `<li><button class="${stateClass(option(key))}" data-key="${esc(key)}" ` +
  `aria-label="${esc(switchLabel(key))}">${esc(tagName(key.slice(2)))}</button></li>`;

function ownKeywords() {
  const known = [...new Set(talks.flatMap(talk => talk.kw))].map(tagName).sort();
  const switched = Object.keys(tagSwitches()).filter(key => key.startsWith('K:'));
  return `<h2>${th('taste.own')}</h2>
    <form class="controls" id="addKeyword">
      <label for="word">${th('taste.word')}</label>
      <input id="word" list="words" placeholder="${th('taste.example')}" maxlength="40" autocomplete="off">
      <datalist id="words">${known.map(name => `<option value="${esc(name)}">`).join('')}</datalist>
      <button value="1" aria-label="${th('taste.turnOn')}">${th('taste.on')}</button>
      <button value="-1" aria-label="${th('taste.turnOff')}">${th('taste.off')}</button>
    </form>
    <ul class="tags" aria-label="${th('taste.own')}">${switched.map(keywordChip).join('')}</ul>`;
}

// Alle Themen, von „mag ich“ bis „mag ich nicht“, noch Ungelerntes zuletzt
function topicBars() {
  const learnedTopics = Object.entries(learned)
    .filter(([key]) => key.startsWith('T:'))
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);
  const all = new Set([...learnedTopics, ...talks.flatMap(talk => talk.tp.map(topic => 'T:' + topic))]);
  const max = Math.max(0.01, ...[...all].map(key => Math.abs(learned[key] || 0)));
  return [...all].map(key => topicBar(key, learned[key] || 0, max)).join('');
}
function topicBar(key, weight, max) {
  const opinion = th('taste.' + (weight > 0 ? 'like' : weight < 0 ? 'dislike' : 'unknown'));
  const color = weight > 0 ? 'yes' : 'no';
  const style = `width:${(Math.abs(weight) / max) * 100}%;background:var(--${color})${weight ? '' : ';visibility:hidden'}`;
  return `<li class="bar">
      <span>${esc(tagName(key.slice(2)))}${srOnly(', ' + opinion)}</span>
      <i aria-hidden="true" style="${style}">${weight > 0 ? '+' : '−'}</i>
      <button class="switch ${stateClass(option(key))}" data-key="${esc(key)}" aria-label="${esc(switchLabel(key))}">
        ${th('taste.' + stateName(option(key)))}</button>
    </li>`;
}

// sign: 1 für anziehende, -1 für abschreckende
function learnedKeywords(sign) {
  const chips = Object.entries(learned)
    .filter(([key, weight]) => key.startsWith('K:') && weight * sign > 0.05 && !option(key))
    .sort((a, b) => sign * (b[1] - a[1]))
    .slice(0, 20)
    .map(([key]) => keywordChip(key));
  return chips.join('') || `<li>${th('taste.none')}</li>`;
}

function rejectedTalks() {
  const rejected = Object.values(byTitle)
    .map(dates => dates.find(talk => end(talk) > now()))
    .filter(talk => talk && rate(talk) < 0)
    .sort((a, b) => votes[b.t][1] - votes[a.t][1]);
  if (!rejected.length) return `<p>${th('taste.none')}</p>`;
  const rows = rejected.map(
    talk => `<li class="row">
        <p class="time">${dayTag(talk)}${formatTime(talk.ts)}</p>
        <div>${openButton(talk)}</div>
      </li>`,
  );
  return `<details id="rejected"${$('rejected')?.open ? ' open' : ''}>
      <summary>${th('taste.talks', {count: rejected.length})} <span>${th('taste.change')}</span></summary>
      <div><ul class="rows">${rows.join('')}</ul></div>
    </details>`;
}

function transferSection() {
  return `<h2>${th('move.title')}</h2>
    <p class="note">${th('move.note')}</p>
    <label for="data">${th('move.field')}</label>
    <textarea id="data" rows="2" autocomplete="off" spellcheck="false"></textarea>
    <div class="controls">
      <button id="copy">${th('move.copy')}</button>
      <button id="paste">${th('move.paste')}</button>
    </div>`;
}

// ---- Bedienung ----

// Automatik -> An -> Aus -> Automatik
function toggleTag(key) {
  setOption(key, {0: 1, 1: -1, [-1]: 0}[option(key)]);
  learn();
  show();
}
function addKeyword(value) {
  const word = $('word').value.trim().toLowerCase();
  if (!word) return;
  const isWord = name => name.toLowerCase() === word;
  const known = talks.flatMap(talk => talk.kw).find(keyword => isWord(keyword) || isWord(tagName(keyword)));
  const key = 'K:' + (known || word);
  setOption(key, value);
  learn();
  $('word').value = '';
  show();
  $('word').focus();
  say(switchLabel(key));
}

// field: nimmt die Daten auf, wenn die Zwischenablage gesperrt ist
async function copyData(field) {
  const data = JSON.stringify(votes);
  try {
    await navigator.clipboard.writeText(data);
    toast(tr('move.copied'));
  } catch {
    field.hidden = false;
    field.value = data;
    field.select();
    toast(tr('move.byHand'));
  }
}
function pasteData() {
  const theirs = parseVotes($('data').value);
  if (!Object.keys(theirs).length) return toast(tr('move.invalid'));
  votes = combineVotes(votes, theirs);
  userChanged = true;
  save();
  learn();
  show();
  toast(tr('move.done', {count: ratedTalks().length}));
  askForNotifications();
}
