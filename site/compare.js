// Überschneidungen zwischen Gewähltem und Engelschichten finden und gegenüberstellen
const shiftsAhead = () => angel.list.filter(shift => end(shift) > now());
const chosenDates = () => [...currentPlan().filter(talk => rate(talk) >= 1), ...shiftsAhead()].sort(byTime);

// 'id|id' -> [früher, später]
function chosenOverlaps() {
  const dates = chosenDates();
  const pairs = new Map();
  dates.forEach((a, i) => {
    for (const b of dates.slice(i + 1)) {
      if (overlaps(a, b) && !(a.shift && b.shift)) pairs.set(`${a.id}|${b.id}`, [a, b]);
    }
  });
  return pairs;
}
function lastRated(dates) {
  const ratedAt = talk => votes[talk.t]?.[1] || 0;
  return dates.filter(date => !date.shift).reduce((a, b) => (ratedAt(b) > ratedAt(a) ? b : a));
}
const partners = (talk, pairs) =>
  pairs.filter(pair => pair.includes(talk)).map(pair => pair.find(other => other !== talk));

// Ist durch die Bewertung von title eine Überschneidung dazugekommen, beide Seiten gegenüberstellen
function compareNewOverlaps(before, title, opener) {
  const added = [...chosenOverlaps()].filter(([key]) => !before.has(key)).map(([, pair]) => pair);
  if (!added.length) return false;
  const talk = added.flat().find(date => date.t === title && !date.shift) || lastRated(added[0]);
  openComparison(talk, partners(talk, added), opener, {afterRating: true});
  return true;
}

// Vergleichen im Plan. In einer Kette A-B-C hat nicht jeder mit jedem zu tun, deshalb zeigt jeder weitere Tipp
// die noch nicht gezeigten Paare des Kastens
const compared = new Set();
function compareGroup(id, opener) {
  const group = groupOverlaps(chosenDates()).find(dates => dates.some(date => date.id === id)) || [];
  const pairs = [...chosenOverlaps()].filter(([, pair]) => group.some(date => date.id === pair[0].id));
  let open = pairs.filter(([key]) => !compared.has(key));
  if (!open.length) {
    compared.clear();
    open = pairs;
  }
  if (!open.length) return;
  const talk = lastRated(open.flatMap(([, pair]) => pair));
  const shown = open.filter(([, pair]) => pair.includes(talk));
  for (const [key] of shown) compared.add(key);
  openComparison(
    talk,
    shown.map(([, pair]) => pair.find(date => date !== talk)),
    opener,
  );
}

// „12 Minuten gleichzeitig“ oder „nur 5 Minuten für den Raumwechsel“
function overlapText(a, b) {
  const minutes = Math.round((Math.min(end(a), end(b)) - Math.max(a.ts, b.ts)) / 60);
  if (!minutes) return tr('clash.noGap');
  return tr(minutes > 0 ? 'clash.both' : 'clash.gap', {count: Math.abs(minutes)});
}

let comparison; // {talk, others, afterRating}
function openComparison(talk, others, opener, {afterRating = false} = {}) {
  comparison = {talk, others, afterRating};
  const hasShift = others.some(date => date.shift);
  const onlyShifts = others.every(date => date.shift);
  const summary = others.length > 1 ? tr('clash.with', {n: others.length}) : overlapText(talk, others[0]) + '.';
  const keepNew = hasShift ? '' : `<button data-keep="new">${th('clash.keepNew')}</button>`;
  openDialog(
    `<article class="card duel">
      <header>
        <h2 tabindex="-1" id="dialogTitle" autofocus>${th('clash.title')}</h2>
        <p>${esc(summary[0].toUpperCase() + summary.slice(1))}</p>
      </header>
      <div class="cols">
        <div><span class="tag filled" style="--tint:var(--yes)">${th('clash.new')}</span>${comparisonSide(talk)}</div>
        <div>
          <span class="tag filled" style="--tint:var(--maybe)">${th('clash.old')}</span>
          ${others.map(comparisonSide).join('')}
        </div>
      </div>
      ${timelines([talk], others)}
      <div class="buttons" role="group" aria-label="${th('clash.ask')}">
        ${keepNew}
        <button data-keep="old">${th(onlyShifts ? 'clash.keepShift' : 'clash.keepOld')}</button>
        <button data-keep="both">${th('clash.keepBoth')}</button>
        <p class="note" style="margin:0">${th('clash.note')}</p>
      </div>
    </article>`,
    opener,
  );
  $('dialog').scrollTop = 0;
}
function comparisonSide(date) {
  const place = [date.room, ...(date.shift ? [] : languageFacts(date))].join(', ');
  const until = `<span aria-hidden="true">–</span>${srOnly(` ${th('until')} `)}${formatTime(end(date))}`;
  const heading = `<h3 ${date.shift ? '' : `lang="${titleLanguage(date)}"`}>${esc(date.t)}</h3>
    <p><strong>${formatWeekday(date.ts)} ${formatTime(date.ts)}${until}</strong><br>
      ${esc(place)}</p>`;
  if (date.shift) return `${heading}<p><span class="tag">${th('shift.one')}</span></p>`;
  const rating = {rating: ratingText(rate(date)), p: Math.round(probability(model, date) * 100)};
  return `${heading}${date.norec ? `<p>${norecTag(date)}</p>` : ''}
    <p><span class="tag">${th('clash.fits', rating)}</span></p>
    <p class="desc" lang="${textLanguage(date.d)}">${esc(date.d.slice(0, 400))}</p>`;
}
function timelines(...sides) {
  const dates = sides.flat();
  const start = Math.min(...dates.map(date => date.ts));
  const length = Math.max(...dates.map(end)) - start;
  const percent = seconds => (seconds / length) * 100 + '%';
  const bar = (date, color) =>
    `<i style="--tint:var(--${color});left:${percent(date.ts - start)};width:${percent(date.min * 60)}"></i>`;
  return ['yes', 'maybe']
    .map((color, i) => sides[i].map(date => bar(date, color)).join(''))
    .map(bars => `<div class="timeline" aria-hidden="true">${bars}</div>`)
    .join('');
}

// keep: 'new', 'old' oder 'both'. Was nicht bleibt, wird zu Vielleicht
function settleComparison(keep) {
  const {talk, others, afterRating} = comparison;
  const talksOnly = others.filter(date => !date.shift);
  const dropped = {new: talksOnly, old: [talk], both: []}[keep];
  dropped.forEach((date, i) => rateTalk(date, 0.5, {sameStep: afterRating || i > 0}));
  $('dialog').close();
  show();
  if (!$('plan').hidden) {
    const kept = (keep === 'old' && talksOnly[0]) || talk;
    focusInPlace(document.querySelector(`[data-open="${CSS.escape(kept.id)}"]`));
  }
  const titles = dropped.map(date => date.t).join('; ');
  toast(titles ? tr('clash.nowMaybe', {titles}) : tr('clash.keptBoth'), {undoable: dropped.length > 0});
}
