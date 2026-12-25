/* Flashcards: setup, session (SRS), quick quiz + word sheet used by dialogues/grammar/dictionary. */
(() => {
  const { h, jp, pill, toast, sheet, shuffle, today } = Canto.ui;
  const D = Canto.data, P = Canto.progress, S = Canto.srs;

  const KIND_LABEL = { f: 'Word → meaning', r: 'Meaning → word', p: 'Particles & endings', n: 'Numbers', g: 'Grammar examples', d: 'Dialogue lines' };
  const KINDS = ['f', 'r', 'p', 'n', 'g', 'd'];
  const MODES = [['mixed', 'Due + new', 'Cards due today first, then new cards up to your daily limit'], ['due', 'Due only', 'Just what the schedule says'], ['new', 'New only', 'Cards you have never seen'], ['cram', 'Cram', 'Everything in scope, shuffled'], ['set', 'Whole set', 'Every card in the chosen units and sets, seen or new, no daily limit']];

  // ---------- Setup ----------
  Canto.views.study = (query = {}) => {
    const saved = P.load().lastStudy || {};
    const cardUnits = () => D.units().filter((u) => D.hasCards(u.id));
    const unitIds = (query.unit ? [query.unit] : query.units === 'all' || !saved.unitIds ? cardUnits().map((u) => u.id) : saved.unitIds).filter((id) => D.hasCards(id));
    // Unit buttons ("Study this unit", "Study Set 1") use the default card types from Settings,
    // not whatever the last custom session happened to use.
    const kinds = query.kinds ? Object.fromEntries(KINDS.map((k) => [k, query.kinds.split(',').includes(k)]))
      : query.unit ? Object.assign({}, P.settings().cardKinds)
      : Object.assign({}, P.settings().cardKinds, saved.kinds || {});
    let mode = query.mode || saved.mode || 'mixed';
    let sections = saved.sections || [];
    let limit = saved.limit || P.settings().newPerDay;
    const state = { unitIds: [...unitIds], kinds: { ...kinds }, sections: [...sections], mode, limit };
    if (query.unit) state.sections = query.sets ? query.sets.split(',') : [];

    const wrap = h('div', { class: 'fc-wrap' });
    wrap.append(h('div', { class: 'pagehead' }, h('h1', { text: 'Flashcards' }), h('div', { class: 'sub', text: 'Pick a scope. Grades feed the schedule, so daily review stays honest.' })));

    // Units
    const unitChips = h('div', { class: 'chips' });
    const unitSec = h('div', { class: 'setup-section' }, h('div', { class: 'row between' }, h('h3', { text: 'Units' }), h('div', { class: 'btngroup' }, h('button', { class: 'btn sm ghost', text: 'All', onClick: () => setUnits(cardUnits().map((u) => u.id)) }), h('button', { class: 'btn sm ghost', text: 'None', onClick: () => setUnits([]) }))), unitChips,
      h('div', { class: 'small muted', style: { marginTop: '6px' }, text: 'Word cards come only from each unit\'s Vocabulary slides. Unit 0 and grammar-slide words are in the Dictionary.' }));
    function setUnits(ids) { state.unitIds = ids; renderUnits(); renderSections(); update(); }
    function renderUnits() {
      unitChips.innerHTML = '';
      for (const u of cardUnits()) unitChips.append(Canto.ui.chip(`${u.number} · ${u.title}`, state.unitIds.includes(u.id), (on) => { state.unitIds = on ? [...state.unitIds, u.id] : state.unitIds.filter((x) => x !== u.id); renderSections(); update(); }));
    }
    // Sections
    const secChips = h('div', { class: 'chips' });
    const secSec = h('div', { class: 'setup-section' }, h('h3', { text: 'Sets' }), h('div', { class: 'small muted mb', text: 'Each unit has two vocabulary sets, one per Vocabulary slide. Leave both off for the whole unit. A set includes the particles on its slide; numbers belong to no set.' }), secChips);
    function renderSections() {
      secChips.innerHTML = '';
      const secs = D.sections(state.unitIds);
      state.sections = state.sections.filter((s) => secs.includes(s));
      for (const s of secs) secChips.append(Canto.ui.chip(s, state.sections.includes(s), (on) => { state.sections = on ? [...state.sections, s] : state.sections.filter((x) => x !== s); update(); }, 'small'));
    }
    // Kinds
    const kindChips = h('div', { class: 'chips' });
    for (const k of KINDS) kindChips.append(Canto.ui.chip(KIND_LABEL[k], !!state.kinds[k], (on) => { state.kinds[k] = on; update(); }));
    const kindSec = h('div', { class: 'setup-section' }, h('h3', { text: 'Card types' }), kindChips);
    // Mode
    const modeChips = h('div', { class: 'chips' });
    const modeDesc = h('div', { class: 'small muted', style: { marginTop: '6px' } });
    for (const [m, label] of MODES) modeChips.append(Canto.ui.chip(label, state.mode === m, () => { state.mode = m; [...modeChips.children].forEach((c) => c.classList.toggle('on', c.textContent === label)); update(); }));
    const limitInput = h('input', { type: 'number', min: 1, max: 500, value: state.limit, style: { width: '90px' }, onInput: (e) => { state.limit = Math.max(1, +e.target.value || 1); update(); } });
    const modeSec = h('div', { class: 'setup-section' }, h('h3', { text: 'Mode' }), modeChips, modeDesc, h('div', { class: 'row mt' }, h('span', { class: 'small muted', text: 'New cards limit' }), limitInput));

    const summary = h('div', { class: 'card' });
    const startBtn = h('button', { class: 'btn primary block', text: 'Start' });
    function update() {
      const cards = P.buildCards({ unitIds: state.unitIds, sections: state.sections, kinds: state.kinds });
      const c = P.dueCount(cards);
      modeDesc.textContent = MODES.find((m) => m[0] === state.mode)[2];
      const n = plannedCount(cards, state);
      summary.innerHTML = '';
      summary.append(h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(4, 1fr)' } },
        h('div', { class: 'stat' }, h('b', { text: String(c.total) }), h('span', { text: 'in scope' })),
        h('div', { class: 'stat' }, h('b', { text: String(c.backlog) }), h('span', { text: 'due' })),
        h('div', { class: 'stat' }, h('b', { text: String(c.fresh) }), h('span', { text: 'new' })),
        h('div', { class: 'stat' }, h('b', { text: String(n) }), h('span', { text: 'this session' }))));
      startBtn.disabled = n === 0;
      startBtn.textContent = n ? `Start · ${n} cards` : 'Nothing to study with this scope';
    }
    startBtn.addEventListener('click', () => {
      // Remember the custom setup, but not one-tap sessions from a unit's buttons.
      if (!query.unit) { P.load().lastStudy = { unitIds: state.unitIds, kinds: state.kinds, sections: state.sections, mode: state.mode, limit: state.limit }; P.save(); }
      const cards = P.buildCards({ unitIds: state.unitIds, sections: state.sections, kinds: state.kinds });
      Canto.startSession(buildQueue(cards, state), { title: sessionTitle(state) });
    });
    renderUnits(); renderSections(); update();
    wrap.append(unitSec, secSec, kindSec, modeSec, summary, h('div', { class: 'mt' }, startBtn));
    if (query.go === '1') setTimeout(() => startBtn.disabled || startBtn.click(), 0);
    return wrap;
  };

  function sessionTitle(state) {
    const us = state.unitIds.length === D.units().length ? 'All units' : state.unitIds.map((id) => 'U' + (D.unit(id) || {}).number).join(' ');
    // A unit's Study Set button: name the set itself, e.g. "Unit 8 · Set 2".
    if (state.mode === 'set' && state.unitIds.length === 1) return `Unit ${(D.unit(state.unitIds[0]) || {}).number} · ${state.sections.length ? state.sections.join(' + ') : 'all sets'}`;
    return `${MODES.find((m) => m[0] === state.mode)[1]} · ${us}`;
  }

  function split(cards) {
    const t = today(); const p = P.load();
    const due = [], fresh = [];
    for (const c of cards) { const s = p.cards[c.key]; if (S.isNew(s)) fresh.push(c); else if (S.isDue(s, t)) due.push(c); }
    // Due cards are shuffled: sorting by date would replay them in the order they were learned.
    return { due: shuffle(due), fresh };
  }
  function plannedCount(cards, state) {
    const { due, fresh } = split(cards);
    if (state.mode === 'cram' || state.mode === 'set') return cards.length;
    if (state.mode === 'due') return due.length;
    if (state.mode === 'new') return Math.min(fresh.length, state.limit);
    return due.length + Math.min(fresh.length, state.limit);
  }
  // New cards: all word→meaning cards first, then meaning→word, then grammar and dialogue lines
  // (otherwise a word's reverse card would follow its forward card and give the answer away),
  // shuffled within each group so the order isn't memorised.
  const KIND_RANK = { f: 0, p: 1, n: 1, r: 2, g: 3, d: 4 };
  function orderNew(fresh) {
    const groups = [[], [], [], [], []];
    for (const c of fresh) groups[KIND_RANK[c.kind] ?? 4].push(c);
    return groups.flatMap((g) => shuffle(g));
  }
  Canto.orderNew = orderNew;

  function buildQueue(cards, state) {
    const { due, fresh } = split(cards);
    if (state.mode === 'cram') return shuffle([...cards]);
    // Whole set: everything in scope, word cards before reverse cards (so one never gives the other away), shuffled.
    if (state.mode === 'set') return orderNew([...cards]);
    if (state.mode === 'due') return due;
    const news = orderNew(fresh).slice(0, state.limit);
    if (state.mode === 'new') return news;
    return [...due, ...news];
  }

  Canto.views.review = (query = {}) => {
    const kinds = P.settings().cardKinds;
    const cards = P.buildCards({ unitIds: null, kinds });
    const { due: allDue, fresh } = split(cards);
    const extra = Math.max(0, +query.more || 0);
    const due = shuffle(P.todayDue(cards, { extra }));
    // New cards wait until the backlog is gone, so it shrinks instead of growing.
    const news = allDue.length || Canto.plan.off() ? [] : orderNew(fresh).slice(0, P.settings().newPerDay);   // a planned day off: no new cards
    if (!due.length && !news.length) return h('div', { class: 'empty' }, allDue.length ? `Today's reviews are done. ${allDue.length} more are waiting for the next few days. ` : 'Nothing due right now. ',
      allDue.length ? h('a', { href: '#/review?more=10', text: 'Do 10 more' }) : h('a', { href: '#/study', text: 'Start a custom session' }), '.');
    const queue = due.length ? due : news;
    setTimeout(() => Canto.startSession(queue, { title: extra ? 'Extra reviews' : due.length ? 'Daily review' : 'New cards' }), 0);
    return h('div', { class: 'loading', text: 'Starting…' });
  };

  // ---------- Card faces ----------
  function faces(card, { showJpOnFront = P.settings().showJpOnFront } = {}) {
    const front = h('div'), back = h('div', { class: 'back' });
    const add = (el, ...c) => Canto.ui.append(el, c);   // skips null children (native append prints "null")
    const long = (s) => (s || '').length > 10;
    const supplied = (v) => v.zh_source === 'supplied' ? h('sup', { class: 'small muted', title: 'Characters added by the app; the slides print only the romanisation', text: '†' }) : null;
    if (card.kind === 'f') {
      add(front, h('div', { class: 'zh' + (long(card.v.zh) ? ' long' : '') }, card.v.zh || '', supplied(card.v)));
      if (!card.v.zh || showJpOnFront) add(front, h('div', { class: 'jp' }, jp(card.v.jp)));
      add(back, !showJpOnFront && card.v.zh ? h('div', { class: 'jp' }, jp(card.v.jp)) : null, h('div', { class: 'en' + (long(card.v.en) ? ' long' : ''), text: card.v.en }), card.v.notes ? h('div', { class: 'notes', text: card.v.notes }) : null);
    } else if (card.kind === 'r') {
      add(front, h('div', { class: 'en' + (long(card.v.en) ? ' long' : ''), text: card.v.en }), card.v.pos ? h('div', { class: 'small muted', text: card.v.pos }) : null);
      add(back, h('div', { class: 'zh' + (long(card.v.zh) ? ' long' : '') }, card.v.zh || '', supplied(card.v)), h('div', { class: 'jp' }, jp(card.v.jp)), card.v.notes ? h('div', { class: 'notes', text: card.v.notes }) : null);
    } else if (card.kind === 'p') {
      // Particles and endings are learned by what they do, so the back shows the course's own examples.
      add(front, h('div', { class: 'small muted mb', text: card.v.fn === 'ending' ? 'Ending' : 'Particle' }),
        h('div', { class: 'zh' + (long(card.v.zh) ? ' long' : '') }, card.v.zh || '', supplied(card.v)), h('div', { class: 'jp' }, jp(card.v.jp)));
      const exs = D.examplesFor(card.v);
      add(back, h('div', { class: 'en' + (long(card.v.en) ? ' long' : ''), text: card.v.en }), card.v.notes ? h('div', { class: 'notes', text: card.v.notes }) : null,
        exs.length ? h('div', { class: 'exs' }, exs.map((e) => h('div', { class: 'ex' }, h('div', { class: 'ejp' }, jp(e.jp)), e.zh ? h('div', { class: 'zh ezh', text: e.zh }) : null, h('div', { class: 'een', text: e.en })))) : null);
    } else if (card.kind === 'n') {
      // Say the number: numeral on the front, Cantonese on the back.
      const numeral = /^\d+$/.test(card.v.en);
      add(front, h('div', { class: numeral ? 'zh' : 'en' + (long(card.v.en) ? ' long' : ''), text: card.v.en }), numeral ? h('div', { class: 'small muted', text: 'say it in Cantonese' }) : null);
      add(back, h('div', { class: 'zh' }, card.v.zh || ''), h('div', { class: 'jp' }, jp(card.v.jp)), card.v.notes ? h('div', { class: 'notes', text: card.v.notes }) : null);
    } else if (card.kind === 'g') {
      add(front, h('div', { class: 'small muted mb', text: card.g.title }), h('div', { class: 'en long', text: card.e.en }));
      add(back, h('div', { class: 'jp' }, jp(card.e.jp)), card.e.zh ? h('div', { class: 'zh long', text: card.e.zh }) : null, card.e.lit ? h('div', { class: 'lit', text: 'lit. ' + card.e.lit }) : null);
    } else if (card.kind === 'd') {
      add(front, h('div', { class: 'small muted mb', text: `${card.d.title} · ${card.l.speaker || ''}` }), h('div', { class: 'en long', text: card.l.en }));
      add(back, h('div', { class: 'jp' }, jp(card.l.jp)), card.l.zh ? h('div', { class: 'zh long', text: card.l.zh }) : null);
    }
    return { front, back };
  }
  Canto.cardFaces = faces;

  // ---------- Session ----------
  Canto.session = null;
  Canto.startSession = (queue, { title = 'Study', affectSchedule = true } = {}) => {
    Canto.session = { queue: [...queue], i: 0, done: 0, title, affectSchedule, grades: [0, 0, 0, 0], total: queue.length, again: 0, xp0: Canto.game.compute().total };
    location.hash = '#/study/session';
  };

  Canto.views.session = () => {
    const s = Canto.session;
    if (!s || !s.queue.length) { setTimeout(() => (location.hash = '#/study'), 0); return h('div', { class: 'loading', text: '…' }); }
    const wrap = h('div', { class: 'fc-wrap' });
    const bar = h('div', { class: 'progress' }, h('i'));
    const counter = h('span');
    wrap.append(h('div', { class: 'fc-top' }, h('a', { href: '#/study', class: 'btn sm ghost', text: '✕' }), h('span', { text: s.title }), bar, counter));
    const cardHost = h('div');
    wrap.append(cardHost);
    let flipped = false;

    function renderCard() {
      cardHost.innerHTML = '';
      if (s.i >= s.queue.length) return renderSummary();
      const card = s.queue[s.i];
      const { front, back } = faces(card);
      const u = D.unit(card.unitId);
      const starOn = card.v ? P.star(card.v.id) : false;
      const star = card.v ? h('span', { class: 'star ' + (starOn ? 'on' : ''), text: '★', onClick: (e) => { e.stopPropagation(); star.classList.toggle('on', P.toggleStar(card.v.id)); } }) : null;
      const fc = h('div', { class: 'fc' }, h('span', { class: 'kind', text: KIND_LABEL[card.kind] }), h('span', { class: 'unitref', text: u ? 'Unit ' + u.number : '' }), front, star, h('div', { class: 'hint', text: 'tap or press space to flip' }));
      flipped = false;
      const grades = h('div', { class: 'fc-grades' });
      const flipBtn = h('button', { class: 'btn block fc-flip', text: 'Show answer' });
      const flip = () => {
        if (flipped) return; flipped = true;
        fc.append(back); fc.querySelector('.hint').remove();
        flipBtn.remove();
        const prev = S.preview(P.card(card.key), today());
        const labels = [['Again', prev[0]], ['Hard', prev[1]], ['Good', prev[2]], ['Easy', prev[3]]];
        labels.forEach(([label, sub], g) => grades.append(h('button', { class: 'g' + g, onClick: () => grade(g) }, label, h('small', { text: sub + ' · ' + (g + 1) }))));
        cardHost.append(grades);
        Canto.ui.reveal(grades);
      };
      fc.addEventListener('click', flip); flipBtn.addEventListener('click', flip);
      cardHost.append(fc, flipBtn);
      counter.textContent = `${s.done} / ${s.total}`;
      bar.firstChild.style.width = Math.round((s.done / s.total) * 100) + '%';
      wrap._flip = flip; wrap._grade = grade;
      function grade(g) {
        if (s.affectSchedule) P.grade(card.key, g);
        s.grades[g]++;
        if (g === 0) { // re-queue a few cards later
          s.again++;
          const pos = Math.min(s.queue.length, s.i + 1 + Math.min(4, s.queue.length - s.i - 1));
          s.queue.splice(pos, 0, card);
          if (!card._requeued) { card._requeued = true; }
        } else s.done++;
        s.i++;
        renderCard();
      }
    }
    function renderSummary() {
      updateDuePill();
      const [a, hd, g, e] = s.grades;
      cardHost.append(h('div', { class: 'card center' },
        h('div', { class: 'eyebrow', text: 'Session complete' }),
        h('h2', { text: `${s.total} cards` }),
        h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(4, 1fr)' } },
          h('div', { class: 'stat' }, h('b', { style: { color: 'var(--red)' }, text: String(a) }), h('span', { text: 'again' })),
          h('div', { class: 'stat' }, h('b', { style: { color: 'var(--amber)' }, text: String(hd) }), h('span', { text: 'hard' })),
          h('div', { class: 'stat' }, h('b', { style: { color: 'var(--green)' }, text: String(g) }), h('span', { text: 'good' })),
          h('div', { class: 'stat' }, h('b', { style: { color: 'var(--sky)' }, text: String(e) }), h('span', { text: 'easy' }))),
        h('div', { class: 'btngroup mt', style: { justifyContent: 'center' } },
          h('a', { class: 'btn primary', href: '#/study', text: 'Another session' }),
          h('a', { class: 'btn', href: '#/', text: 'Home' }),
          Canto.plan.forgeRow())));
      counter.textContent = `${s.total} / ${s.total}`; bar.firstChild.style.width = '100%';
      Canto.session = null;
      const gained = Canto.game.compute().total - (s.xp0 || 0);
      const head = cardHost.querySelector('.card.center h2');
      if (gained > 0 && head) head.after(h('div', { class: 'xp-gain', text: `+${gained.toLocaleString()} XP` }));
      Canto.game.afterChange();
    }
    renderCard();
    wrap._keys = (e) => {
      if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); wrap._flip && wrap._flip(); }
      else if (/^[1-4]$/.test(e.key) && flipped) wrap._grade(+e.key - 1);
    };
    document.addEventListener('keydown', wrap._keys);
    wrap._cleanup = () => document.removeEventListener('keydown', wrap._keys);
    return wrap;
  };

  function updateDuePill() { Canto.updateDuePill && Canto.updateDuePill(); }

  // ---------- Word sheet (lookup) + quick quiz ----------
  Canto.views.wordSheet = (vocabs, { fromLine } = {}) => {
    const body = h('div');
    for (const v of vocabs) {
      const u = D.unit(v.unitId);
      const fc = P.cardFor(v);   // null = dictionary-only word
      const c = fc ? P.card(fc.key) : null;
      const star = h('span', { class: 'star ' + (P.star(v.id) ? 'on' : ''), text: '★', onClick: () => star.classList.toggle('on', P.toggleStar(v.id)) });
      body.append(h('div', { class: 'def' },
        h('div', { class: 'row between' }, h('span', { class: 'zh', text: v.zh || '—' }), star),
        h('div', { class: 'jp' }, jp(v.jp)),
        h('div', { class: 'en', text: v.en }),
        v.notes ? h('div', { class: 'small muted', text: v.notes }) : null,
        v.zh_source === 'supplied' ? h('div', { class: 'small muted', text: 'Characters added by the app (the course slides print only the romanisation)' + (v.zh_confidence === 'medium' ? ' — worth confirming with your tutor' : '') }) : null,
        h('div', { class: 'row mt' },
          u ? h('a', { class: 'pill', href: `#/unit/${u.id}/vocab`, text: `Unit ${u.number}` + (v.section ? ' · ' + v.section : '') }) : null,
          !fc ? pill('dictionary only') : c && c.reps ? pill(`next ${c.due}`, c.due <= today() ? 'pill-due' : '') : pill('new'),
          fc && fc.kind === 'p' ? pill('particles deck', 'pill-purple') : fc && fc.kind === 'n' ? pill('numbers deck', 'pill-purple') : null,
          h('span', { class: 'grow' }),
          fc ? h('button', { class: 'btn sm', text: 'Quiz me', onClick: () => { sh.close(); Canto.views.quickQuiz(v, fc.kind); } }) : null,
          fc ? h('button', { class: 'btn sm ghost', text: 'Due now', onClick: () => { const cur = P.card(fc.key) || S.fresh(); if (cur.reps) { cur.due = today(); P.setCard(fc.key, cur); } toast('Added to today\'s review'); updateDuePill(); } }) : null)));
    }
    const sh = sheet(body);
    return sh;
  };

  // One card, opened from the home-screen widget's Grade button (#/q/<cardKey>).
  Canto.views.cardQuiz = (rawKey) => {
    const key = decodeURIComponent(rawKey || '');
    const [id, kind] = key.split(':');
    const v = D.byId.vocab[id];
    const card = v ? P.cardFor(v) : null;
    if (!card || (card.kind !== kind && !(kind === 'r' && card.kind === 'f'))) {
      return h('div', { class: 'empty' }, 'That card isn\'t in your flashcards any more. ', h('a', { href: '#/review', text: 'Go to daily review' }), '.');
    }
    if (kind === 'r') { card.kind = 'r'; card.key = key; }
    const wrap = h('div', { class: 'fc-wrap' });
    wrap.append(h('div', { class: 'fc-top' }, h('a', { href: '#/', class: 'btn sm ghost', text: '✕' }), h('span', { text: 'From your widget' })));
    const { front, back } = faces(card);
    const u = D.unit(card.unitId);
    const fc = h('div', { class: 'fc' }, h('span', { class: 'kind', text: KIND_LABEL[card.kind] }), h('span', { class: 'unitref', text: u ? 'Unit ' + u.number : '' }), front, h('div', { class: 'hint', text: 'tap or press space to flip' }));
    const after = h('div');
    const grades = h('div', { class: 'fc-grades' });
    const flipBtn = h('button', { class: 'btn block fc-flip', text: 'Show answer' });
    let flipped = false;
    const flip = () => {
      if (flipped) return; flipped = true;
      fc.append(back); fc.querySelector('.hint').remove(); flipBtn.remove();
      const prev = S.preview(P.card(card.key), today());
      [['Again', prev[0]], ['Hard', prev[1]], ['Good', prev[2]], ['Easy', prev[3]]].forEach(([label, sub], g) =>
        grades.append(h('button', { class: 'g' + g, onClick: () => grade(g, sub) }, label, h('small', { text: sub + ' · ' + (g + 1) }))));
      Canto.ui.reveal(grades);
    };
    const grade = (g, sub) => {
      P.grade(card.key, g);
      Canto.game.afterChange();
      grades.remove();
      updateDuePill();
      const due = P.dueCount(P.buildCards({ unitIds: null, kinds: P.settings().cardKinds })).due;
      after.append(h('div', { class: 'card center mt' },
        h('div', { text: g ? `Saved. Next review in ${sub}.` : 'Saved. It will come back today.' }),
        h('div', { class: 'btngroup mt', style: { justifyContent: 'center' } },
          due ? h('a', { class: 'btn primary', href: '#/review', text: `Review ${due} due` }) : null,
          h('a', { class: 'btn', href: '#/', text: 'Home' }))));
    };
    fc.addEventListener('click', flip); flipBtn.addEventListener('click', flip);
    wrap.append(fc, flipBtn, grades, after);
    wrap._keys = (e) => {
      if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
      else if (/^[1-4]$/.test(e.key) && flipped && grades.isConnected) grades.children[+e.key - 1].click();
    };
    document.addEventListener('keydown', wrap._keys);
    wrap._cleanup = () => document.removeEventListener('keydown', wrap._keys);
    return wrap;
  };

  Canto.views.quickQuiz = (v, kind = 'f') => {
    const card = { key: P.cardKey(v.id, kind), kind, id: v.id, unitId: v.unitId, v };
    const { front, back } = faces(card);
    const fc = h('div', { class: 'fc', style: { minHeight: '220px', cursor: 'pointer' } }, h('span', { class: 'kind', text: 'Quick quiz' }), front, h('div', { class: 'hint', text: 'think of the answer, then tap' }));
    const grades = h('div', { class: 'fc-grades' });
    let flipped = false;
    fc.addEventListener('click', () => {
      if (flipped) return; flipped = true;
      fc.append(back); fc.querySelector('.hint').remove();
      const prev = S.preview(P.card(card.key), today());
      [['Again', prev[0]], ['Hard', prev[1]], ['Good', prev[2]], ['Easy', prev[3]]].forEach(([label, sub], g) => grades.append(h('button', { class: 'g' + g, onClick: () => { P.grade(card.key, g); toast(g ? `Next review in ${sub}` : 'Will come back today'); sh.close(); updateDuePill(); Canto.game.afterChange(); } }, label, h('small', { text: sub }))));
    });
    const sh = sheet(h('div', null, fc, grades));
  };
})();
