/* Progress store (localStorage) + spaced-repetition scheduler (SM-2 variant). */
window.Canto = window.Canto || {};

Canto.srs = (() => {
  // grade: 0 again, 1 hard, 2 good, 3 easy
  function fresh() { return { ease: 2.5, interval: 0, due: '', reps: 0, lapses: 0, last: '', state: 'new' }; }

  function schedule(card, grade, today) {
    const c = Object.assign(fresh(), card || {});
    const wasNew = c.state === 'new' || c.reps === 0;
    c.reps += 1;
    c.last = today;
    if (grade === 0) {
      c.lapses += wasNew ? 0 : 1;
      c.ease = Math.max(1.3, c.ease - 0.2);
      c.interval = 0;
      c.state = 'learning';
      c.due = today;               // stays due today; the session re-queues it
      return c;
    }
    if (wasNew || c.interval === 0) {
      c.interval = grade === 1 ? 1 : grade === 2 ? 1 : 4;
      if (grade === 3) c.ease += 0.15;
    } else {
      if (grade === 1) { c.interval = Math.max(1, Math.round(c.interval * 1.2)); c.ease = Math.max(1.3, c.ease - 0.15); }
      else if (grade === 2) { c.interval = Math.max(1, Math.round(c.interval * c.ease)); }
      else { c.interval = Math.max(2, Math.round(c.interval * c.ease * 1.3)); c.ease += 0.15; }
    }
    c.interval = Math.min(c.interval, 365);
    c.state = c.interval >= 21 ? 'mature' : 'review';
    c.due = Canto.ui.addDays(today, c.interval);
    return c;
  }

  function isDue(card, today) { return !!card && card.reps > 0 && card.due && card.due <= today; }
  function isNew(card) { return !card || !card.reps; }
  function preview(card, today) {
    // human label for what each grade would do, e.g. "1d", "4d"
    return [0, 1, 2, 3].map((g) => {
      const c = schedule(card, g, today);
      if (g === 0) return 'again';
      return c.interval + 'd';
    });
  }
  return { fresh, schedule, isDue, isNew, preview };
})();

Canto.progress = (() => {
  const KEY = 'canto.progress.v1';
  const DEFAULTS = {
    version: 1,
    cards: {},        // cardKey -> srs card
    reviews: {},      // YYYY-MM-DD -> count of grades given
    exercises: {},    // itemId -> { answer, result, done, ts }
    quiz: {},         // cardKey -> { r: right, w: wrong, c: close (tones off), last }
    activity: {},     // date -> { g: {kind: n graded}, learned, q: {r, w, c}, tone, clear, n: cards answered, x: extra quests on }  (game log)
    quizRuns: [],     // finished quizzes: { date, n, first, best, units, practice }
    dlg: {},          // dialogueId -> [dates practised]
    seen: {},         // what the game has already celebrated
    notes: {},        // id -> text
    sessions: { current: 1, completed: {} },
    starred: {},      // vocabId -> true
    settings: {
      theme: 'auto',
      newPerDay: 15,
      reviewsPerDay: 30,   // due cards shown per day; a backlog is spread over the following days
      showJpOnFront: true,
      cardKinds: { f: true, r: true, p: true, n: true, g: false, d: false },
      hideTones: false,
      extraQuests: false,  // the optional daily quests beside the five-card day
    },
    lastStudy: null,  // remembered flashcard setup
  };
  let data = null;

  function load() {
    if (data) return data;
    try {
      const raw = localStorage.getItem(KEY);
      data = raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(DEFAULTS));
    } catch (e) { data = JSON.parse(JSON.stringify(DEFAULTS)); }
    // fill in defaults for older saves
    for (const k of Object.keys(DEFAULTS)) if (data[k] === undefined) data[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
    for (const k of Object.keys(DEFAULTS.settings)) if (data.settings[k] === undefined) data.settings[k] = DEFAULTS.settings[k];
    return data;
  }
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('save failed', e); } }, 60);
  }
  function saveNow() { clearTimeout(saveTimer); try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} }

  function card(key) { return load().cards[key]; }
  function setCard(key, c) { load().cards[key] = c; save(); }
  function grade(key, g) { return gradeAt(key, g, Canto.ui.today()); }
  function gradeAt(key, g, today) {
    const before = card(key);
    const c = Canto.srs.schedule(before, g, today);
    load().cards[key] = c;
    data.reviews[today] = (data.reviews[today] || 0) + 1;
    if (Canto.srs.isDue(before, today)) {   // counts toward today's review limit (once per card)
      if (!data.dueDone || data.dueDone.date !== today) data.dueDone = { date: today, keys: {} };
      data.dueDone.keys[key] = 1;
    }
    if (Canto.game) Canto.game.onGrade(key, !before || !before.reps, today);
    save();
    return c;
  }
  function resetCard(key) { delete load().cards[key]; save(); }

  function streak() {
    const d = load();
    let n = 0;
    let day = Canto.ui.today();
    // today counts if studied; otherwise start from yesterday
    if (!d.reviews[day]) day = Canto.ui.addDays(day, -1);
    while (d.reviews[day]) { n++; day = Canto.ui.addDays(day, -1); }
    return n;
  }
  function reviewedToday() { return load().reviews[Canto.ui.today()] || 0; }

  function exercise(itemId) { return load().exercises[itemId] || null; }
  function setExercise(itemId, patch) {
    const d = load();
    const prev = d.exercises[itemId] || {};
    const next = Object.assign({ answer: '', result: null, done: false }, prev, patch, { ts: Date.now() });
    if (next.done && !prev.done) next.doneAt = Canto.ui.today();   // the game counts the day it was finished
    if (!next.done) delete next.doneAt;
    d.exercises[itemId] = next;
    save();
  }
  function note(id) { return load().notes[id] || ''; }
  function setNote(id, text) { load().notes[id] = text; save(); }
  function star(id) { return !!load().starred[id]; }
  function toggleStar(id) { const d = load(); if (d.starred[id]) delete d.starred[id]; else d.starred[id] = true; save(); return !!d.starred[id]; }

  function settings() { return load().settings; }
  function setSetting(k, v) { load().settings[k] = v; save(); }

  function exportJSON() { saveNow(); return JSON.stringify(load(), null, 2); }
  function importJSON(text, { merge = true } = {}) {
    const incoming = JSON.parse(text);
    if (!incoming || typeof incoming !== 'object' || !incoming.cards) throw new Error('Not a Canto progress file');
    if (!merge) { data = incoming; saveNow(); return; }
    const d = load();
    // merge: keep whichever card was reviewed most recently
    for (const [k, c] of Object.entries(incoming.cards || {})) {
      if (!d.cards[k] || (c.last || '') > (d.cards[k].last || '')) d.cards[k] = c;
    }
    for (const [day, n] of Object.entries(incoming.reviews || {})) d.reviews[day] = Math.max(d.reviews[day] || 0, n);
    for (const [k, x] of Object.entries(incoming.exercises || {})) if (!d.exercises[k] || (x.ts || 0) > (d.exercises[k].ts || 0)) d.exercises[k] = x;
    Object.assign(d.notes, incoming.notes || {});
    Object.assign(d.starred, incoming.starred || {});
    for (const [date, a] of Object.entries(incoming.activity || {})) {
      const cur = d.activity[date];
      if (!cur) { d.activity[date] = a; continue; }
      if (cur.n !== undefined || a.n !== undefined) { const n = (e) => (e.n !== undefined ? e.n : Object.values(e.g || {}).reduce((x, y) => x + y, 0) + ((e.q && (e.q.r + e.q.w + e.q.c)) || 0)); cur.n = Math.max(n(cur), n(a)); }
      if (a.x) cur.x = 1;
      for (const [k, n] of Object.entries(a.g || {})) cur.g[k] = Math.max(cur.g[k] || 0, n);
      for (const k of ['r', 'w', 'c']) cur.q[k] = Math.max(cur.q[k] || 0, (a.q || {})[k] || 0);
      cur.learned = Math.max(cur.learned || 0, a.learned || 0); cur.tone = Math.max(cur.tone || 0, a.tone || 0); cur.clear = cur.clear || a.clear;
    }
    const runKeys = new Set(d.quizRuns.map((r) => JSON.stringify(r)));
    for (const r of incoming.quizRuns || []) if (!runKeys.has(JSON.stringify(r))) d.quizRuns.push(r);
    for (const [id, list] of Object.entries(incoming.dlg || {})) d.dlg[id] = [...new Set([...(d.dlg[id] || []), ...list])].sort();
    for (const k of ['ach', 'steps', 'days', 'weeks', 'q']) if (incoming.seen && incoming.seen[k]) d.seen[k] = Object.assign({}, incoming.seen[k], d.seen[k] || {});
    for (const [k, q] of Object.entries(incoming.quiz || {})) {
      const cur = d.quiz[k];
      if (!cur || (q.last || '') > (cur.last || '')) d.quiz[k] = q;
    }
    if (incoming.sessions) { d.sessions.current = Math.max(d.sessions.current, incoming.sessions.current || 1); Object.assign(d.sessions.completed, incoming.sessions.completed || {}); }
    saveNow();
  }
  function reset() { data = JSON.parse(JSON.stringify(DEFAULTS)); saveNow(); }

  // One-time upgrades after content loads: new card types default on, and a particle that was
  // studied as a word card keeps its schedule in the particles deck.
  function migrate() {
    const d = load();
    let changed = false;
    for (const k of ['p', 'n']) if (d.settings.cardKinds[k] === undefined) { d.settings.cardKinds[k] = true; changed = true; }
    for (const k of ['p', 'n']) if (d.lastStudy && d.lastStudy.kinds && d.lastStudy.kinds[k] === undefined) { d.lastStudy.kinds[k] = true; changed = true; }
    for (const v of Canto.data.allVocab()) {
      if (v.deck !== 'particles') continue;
      const f = d.cards[cardKey(v.id, 'f')];
      if (f && !d.cards[cardKey(v.id, 'p')]) { d.cards[cardKey(v.id, 'p')] = Object.assign({}, f); changed = true; }
    }
    if (changed) saveNow();
  }

  // ---- Card catalogue: everything that can be a flashcard ----
  // kinds: f = zh/jp -> en, r = en -> zh/jp (Vocabulary-slide words only), p = particles & verb endings, n = numbers (numeral -> Cantonese),
  // g = grammar example en -> jp, d = dialogue line en -> jp
  function cardKey(id, kind) { return id + ':' + kind; }
  function cardFor(v) {
    if (v.deck === 'vocab') return { key: cardKey(v.id, 'f'), kind: 'f', id: v.id, unitId: v.unitId, v };
    if (v.deck === 'particles') return { key: cardKey(v.id, 'p'), kind: 'p', id: v.id, unitId: v.unitId, v };
    if (v.deck === 'numbers') return { key: cardKey(v.id, 'n'), kind: 'n', id: v.id, unitId: v.unitId, v };
    return null;
  }
  function buildCards({ unitIds, sections, kinds }) {
    const out = [];
    const D = Canto.data;
    for (const u of D.units()) {
      if (unitIds && unitIds.length && !unitIds.includes(u.id)) continue;
      if (kinds.f || kinds.r) {
        for (const v of u.vocab) {
          if (v.deck !== 'vocab') continue;
          if (sections && sections.length && !sections.includes(v.section || 'Other')) continue;
          if (kinds.f) out.push({ key: cardKey(v.id, 'f'), kind: 'f', id: v.id, unitId: u.id, v });
          if (kinds.r) out.push({ key: cardKey(v.id, 'r'), kind: 'r', id: v.id, unitId: u.id, v });
        }
      }
      const inSets = (v) => !sections || !sections.length || sections.includes(v.section || 'Other');
      if (kinds.p) for (const v of u.vocab) if (v.deck === 'particles' && inSets(v)) out.push({ key: cardKey(v.id, 'p'), kind: 'p', id: v.id, unitId: u.id, v });
      if (kinds.n) for (const v of u.vocab) if (v.deck === 'numbers' && inSets(v)) out.push({ key: cardKey(v.id, 'n'), kind: 'n', id: v.id, unitId: u.id, v });
      if (kinds.g) for (const g of u.grammar) for (const e of g.examples || []) if (e.jp && e.en) out.push({ key: cardKey(e.id, 'g'), kind: 'g', id: e.id, unitId: u.id, e, g });
      if (kinds.d) for (const d of u.dialogues) for (const l of d.lines || []) if (l.jp && l.en) out.push({ key: cardKey(l.id, 'd'), kind: 'd', id: l.id, unitId: u.id, l, d });
    }
    return out;
  }
  function dueCount(cards) {
    const today = Canto.ui.today();
    const d = load();
    let due = 0, fresh = 0, learned = 0;
    for (const c of cards) {
      const s = d.cards[c.key];
      if (Canto.srs.isNew(s)) fresh++;
      else { learned++; if (Canto.srs.isDue(s, today)) due++; }
    }
    const today_ = todayDue(cards).length;
    return { due: today_, backlog: due, later: due - today_, fresh, learned, total: cards.length };
  }

  // Today's share of the due cards: at most reviewsPerDay a day. Cards already reviewed today that came back (Again)
  // always stay in; the rest of the quota goes to the cards most at risk of being forgotten — shortest interval first,
  // then most overdue. Whatever doesn't fit waits for tomorrow.
  function doneToday() { const dd = load().dueDone; return dd && dd.date === Canto.ui.today() ? dd.keys : {}; }
  function todayDue(cards, { extra = 0 } = {}) {
    const today = Canto.ui.today(), d = load(), done = doneToday();
    const again = [], rest = [];
    for (const c of cards) { const s = d.cards[c.key]; if (Canto.srs.isDue(s, today)) (done[c.key] ? again : rest).push(c); }
    const quota = Math.max(0, (settings().reviewsPerDay || 30) - Object.keys(done).length) + extra;
    rest.sort((a, b) => { const x = d.cards[a.key], y = d.cards[b.key]; return (x.interval || 0) - (y.interval || 0) || (x.due < y.due ? -1 : x.due > y.due ? 1 : 0); });
    return [...again, ...rest.slice(0, quota)];
  }
  function unitStats(unitId) {
    const cards = buildCards({ unitIds: [unitId], kinds: { f: true, r: false } });
    const d = load();
    let seen = 0, mature = 0;
    for (const c of cards) { const s = d.cards[c.key]; if (s && s.reps) { seen++; if ((s.interval || 0) >= 21) mature++; } }
    return { total: cards.length, seen, mature };
  }

  return { load, save, saveNow, card, setCard, grade, gradeAt, resetCard, streak, reviewedToday, exercise, setExercise, note, setNote, star, toggleStar, settings, setSetting, todayDue, exportJSON, importJSON, reset, migrate, cardKey, cardFor, buildCards, dueCount, unitStats };
})();
