/* Plan updates, reminders and the word of the day.

   PLAN. A plan is a small private JSON file: the daily card floor, the lesson time (and its meeting link), days off
   from new cards, reminder switches. It is never part of this (public) site. It arrives through Settings → Plan →
   Import, or as canto-plan.json in a secret GitHub gist if a token is connected here. A newer plan (higher `rev`)
   shows a card listing what it would change; nothing changes until Apply, and the last plan can be undone.
   What is applied lives in localStorage 'canto.plan' (.applied) on this device only — it is not in the progress
   export — except the card floor, which is dated in the progress settings so past days keep the floor they had.

   REMINDERS. In the Android app the page hands over the next 14 days of reminders after every change
   (window.CantoAndroid.reminders) and the app schedules them; see android/…/Reminders.kt for the rules it enforces.

   WORD OF THE DAY. One word a day, the same on every device for a given date and walking through every word before
   any repeats. The Android app gets the next 30 days (window.CantoAndroid.words) for its home-screen widget. */
window.Canto = window.Canto || {};

Canto.plan = (() => {
  const { h, toast, sheet } = Canto.ui;
  const KEY = 'canto.plan', FILE = 'canto-plan.json', API = 'https://api.github.com';
  const P = () => Canto.progress, D = () => Canto.data;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MD = { month: 'short', day: 'numeric' };
  const fmt = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, MD);
  const isDate = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(new Date(d + 'T00:00:00'));

  let st = read();
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage full or blocked */ } }
  const applied = () => st.applied || null;
  const appliedRev = () => (st.applied || {}).rev || 0;
  const pending = () => (st.pending && st.pending.rev > appliedRev() ? st.pending : null);

  // Days off from new cards (a trip, a heavy week): reviews carry on, nothing new is introduced.
  const off = (date = Canto.ui.today()) => ((st.applied || {}).off || []).some((r) => r.start <= date && (r.end || r.start) >= date);

  // ---------- reading a plan ----------
  function check(p) {
    const bad = (m) => { throw new Error(m); };
    if (!p || typeof p !== 'object' || Array.isArray(p)) bad('That isn’t a plan file.');
    if (p.v !== 1) bad('This plan file is a version this app doesn’t know (v ' + p.v + ').');
    if (!Number.isInteger(p.rev) || p.rev < 1) bad('The plan has no revision number (rev).');
    if (p.goals || p.trips || p.fast) bad('That looks like a Forge plan, not a Canto one.');
    const out = { v: 1, rev: p.rev };
    if (p.floor !== undefined) { if (!Number.isInteger(p.floor) || p.floor < 1 || p.floor > 30) bad('The daily card floor has to be between 1 and 30.'); out.floor = p.floor; }
    if (p.lesson) {
      const L = p.lesson, o = {};
      if (L.weekday !== undefined) { if (!Number.isInteger(L.weekday) || L.weekday < 0 || L.weekday > 6) bad('Lesson weekday has to be 0 (Sunday) to 6.'); o.weekday = L.weekday; }
      if (L.time !== undefined) { if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(L.time)) bad('Lesson time has to look like 18:00.'); o.time = L.time; }
      if (L.tz !== undefined) { try { new Intl.DateTimeFormat('en-US', { timeZone: L.tz }); } catch (e) { bad(`Unknown time zone “${L.tz}”.`); } o.tz = L.tz; }
      if (L.link !== undefined) { if (L.link && !/^https:\/\//i.test(L.link)) bad('The meeting link has to start with https://.'); o.link = L.link || ''; }
      if (L.paused !== undefined) o.paused = !!L.paused;
      out.lesson = o;
    }
    if (p.off) out.off = p.off.map((r) => {
      if (!isDate(r.start) || (r.end && !isDate(r.end))) bad('A day off needs dates like 2027-01-05.');
      if (r.end && r.end < r.start) bad('A stretch of days off ends before it starts.');
      return { start: r.start, end: r.end || r.start };
    });
    if (p.reminders) { out.reminders = {}; for (const [k, v] of Object.entries(p.reminders)) if (k in TYPES) out.reminders[k] = !!v; }
    if (p.links) out.links = { forge: !!p.links.forge };
    return out;
  }

  // ---------- what a plan would change ----------
  function steps(p) {
    const cur = applied() || {}, L0 = Canto.lesson(), out = [], add = (text, run) => out.push({ text, run });
    const today = Canto.ui.today();
    if (p.floor !== undefined && p.floor !== Canto.game.floorAt(today)) add(`🖐️ Cards that finish a day: ${p.floor} (was ${Canto.game.floorAt(today)}), from today. Earlier days keep what they earned.`, () => Canto.game.setFloor(p.floor));
    const L = p.lesson || {};
    const when = (x) => `${DAYS[x.weekday]}s at ${x.time} (${x.tz.replace(/^.*\//, '').replace(/_/g, ' ')} time)`;
    const next = Object.assign({}, { weekday: L0.weekday, time: L0.time, tz: L0.tz }, ...['weekday', 'time', 'tz'].map((k) => (L[k] !== undefined ? { [k]: L[k] } : {})));
    if (when(next) !== when(L0)) add(`◷ Lesson: ${when(next)}, shown in your phone’s time. It was ${when(L0)}.`, null);
    if (L.link !== undefined && L.link !== L0.link) add(L.link ? (L0.link ? '🔗 A new meeting link for the Join button.' : '🔗 A meeting link, so Home and Sessions get a Join button. It stays on this device.') : '🔗 The meeting link is removed.', null);
    if (L.paused !== undefined && L.paused !== L0.paused) add(L.paused ? '⏸ Lessons paused: no next session, no lesson reminder.' : '▶ Lessons are back on.', null);
    if (p.off) {
      const txt = (list) => list.filter((r) => r.end >= today).map((r) => (r.start === r.end ? fmt(r.start) : fmt(r.start) + ' – ' + fmt(r.end))).join(', ');
      const a = txt(p.off), b = txt(cur.off || []);
      if (a !== b) add(a ? `🌙 No new cards on: ${a}. Reviews carry on, and the daily reminder rests.` : '🌙 The days off from new cards are cleared.', null);
    }
    for (const [k, v] of Object.entries(p.reminders || {})) if (typeOn(k) !== v) add(`🔔 Reminder “${TYPES[k][0]}”: ${v ? 'on' : 'off'}.`, () => setType(k, v));
    if (p.links && !!P().settings().forgeRow !== p.links.forge) add(`⚒️ “One PT exercise” row after a session: ${p.links.forge ? 'shown' : 'hidden'}.`, () => P().setSetting('forgeRow', p.links.forge));
    return out;
  }
  const changes = (p) => steps(p).map((s) => s.text);

  // ---------- applying and undoing ----------
  function apply(p) {
    const cur = applied() || {};
    const prev = { applied: st.applied ? Object.assign({}, st.applied) : null, floors: JSON.parse(JSON.stringify(P().settings().floors || [])), reminders: JSON.parse(JSON.stringify(P().settings().reminders || null)), forgeRow: !!P().settings().forgeRow };
    for (const s of steps(p)) if (s.run) s.run();
    st.applied = { rev: p.rev, at: Date.now(), lesson: Object.assign({}, cur.lesson || {}, p.lesson || {}), off: p.off || cur.off || [] };
    st.prev = prev; st.last = p; st.pending = null; st.locked = null; st.snoozed = null;
    persist();
    P().saveNow();
    after();
  }
  const canUndo = () => !!(st.applied && st.prev);
  function undo() {
    if (!canUndo()) return false;
    const rev = st.applied.rev, prev = st.prev;
    P().setSetting('floors', prev.floors);
    P().setSetting('reminders', prev.reminders || undefined);
    P().setSetting('forgeRow', prev.forgeRow);
    if (prev.applied) st.applied = prev.applied; else delete st.applied;
    delete st.prev;
    st.snoozed = rev;
    if (st.last && st.last.rev === rev) st.pending = st.last;
    persist();
    P().saveNow();
    after();
    return true;
  }
  function after() { Canto.game.chrome(); Canto.updateDuePill && Canto.updateDuePill(); Canto.native.push(true); push(true); pushWords(true); }

  // ---------- offering a plan ----------
  function offer(obj, src) {
    const p = check(obj);
    if (p.rev <= appliedRev()) return p.rev === appliedRev() ? `That plan (revision ${p.rev}) is the one already in use.` : `That plan (revision ${p.rev}) is older than the one in use (${appliedRev()}).`;
    if (st.pending && st.pending.rev > p.rev) return `A newer plan (revision ${st.pending.rev}) is already waiting.`;
    st.pending = p; st.locked = null;
    if (src === 'file') st.snoozed = null;
    persist();
    return `Plan revision ${p.rev} is ready — nothing changes until you tap Apply.`;
  }
  // Encrypted the same way as Forge's sync file: AES-GCM, key from PBKDF2-SHA256.
  const unb64 = (s) => { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
  async function decrypt(o, pass) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(o.salt), iterations: o.iter || 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.data)))); }
    catch (e) { const err = new Error('That passphrase doesn’t unlock the plan.'); err.needPass = true; throw err; }
  }
  async function readText(text, pass) {
    let o;
    try { o = JSON.parse(text); } catch (e) { throw new Error('That isn’t a plan file (it isn’t JSON).'); }
    if (o && o.forgeEncrypted) {
      const tries = [pass, st.pass].filter(Boolean);
      if (!tries.length) { const e = new Error('This plan is encrypted — enter its passphrase.'); e.needPass = true; throw e; }
      let err = null;
      for (const t of tries) { try { o = await decrypt(o, t); st.pass = t; persist(); err = null; break; } catch (e) { err = e; } }
      if (err) throw err;
    }
    return o;
  }

  // ---------- the gist (optional): the same secret gist Forge syncs to can carry canto-plan.json ----------
  async function gh(path) {
    const res = await fetch(API + path, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + st.token, 'X-GitHub-Api-Version': '2022-11-28' } });
    if (res.status === 401) throw new Error('GitHub rejected the token — it may have expired or be missing the gist scope.');
    if (!res.ok) throw new Error('GitHub error ' + res.status);
    return res.json();
  }
  let fetching = false;
  async function fetchGist({ loud = false } = {}) {
    if (!st.token || fetching) return;
    fetching = true;
    try {
      let g = null;
      if (st.gistId) { try { g = await gh('/gists/' + st.gistId); } catch (e) { g = null; } }
      if (!g || !g.files || !g.files[FILE]) {
        g = null;
        for (let page = 1; page <= 5 && !g; page++) { const list = await gh(`/gists?per_page=100&page=${page}`); g = list.find((x) => x.files && x.files[FILE]) || null; if (list.length < 100) break; }
        if (g) g = await gh('/gists/' + g.id);
      }
      st.checked = Date.now(); st.error = null;
      if (!g) { st.gistId = null; persist(); if (loud) toast(`Connected. No ${FILE} in your gists yet.`, 3600); return; }
      st.gistId = g.id; persist();
      const text = g.files[FILE].content, had = pending() ? pending().rev : 0;
      try {
        const o = await readText(text);
        if (o && o.rev > appliedRev()) { offer(o, 'gist'); if (pending() && pending().rev !== had) redraw(); }
        if (loud) toast(o && o.rev > appliedRev() ? `Plan revision ${o.rev} found.` : 'Connected. The plan there is the one already in use.', 3600);
      } catch (e) {
        if (e.needPass) { if (st.locked !== text) { st.locked = text; persist(); redraw(); } if (loud) toast('Connected. The plan there needs its passphrase.', 3600); }
        else if (loud) toast(e.message, 4000);
      }
    } catch (e) { st.error = e.message; persist(); if (loud) toast(e.message, 4200); }
    finally { fetching = false; }
  }
  function redraw() { const seg = location.hash.replace(/^#\/?/, '').split('/')[0]; if ((!seg || seg === 'settings') && !Canto.session && !Canto.quiz && !document.querySelector('#sheet-root > *')) window.dispatchEvent(new HashChangeEvent('hashchange')); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st.token && Date.now() - (st.checked || 0) > 60000) fetchGist(); });

  // ---------- UI ----------
  function doApply(p) {
    apply(p);
    toast(`Plan revision ${p.rev} applied`, 2600);
    redrawNow();
  }
  const redrawNow = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  const list = (p) => { const lines = changes(p); return lines.length ? h('ul', { class: 'gbody small' }, ...lines.map((t) => h('li', { text: t }))) : h('div', { class: 'small muted', text: 'It matches what’s already set, so applying it changes nothing.' }); };
  function unlockBox() {
    const inp = h('input', { type: 'password', placeholder: 'Plan passphrase', autocomplete: 'off' });
    return h('div', { class: 'row mt' }, inp, h('button', { class: 'btn sm primary', text: 'Unlock', onClick: async () => { try { toast(offer(await readText(st.locked, inp.value), 'gist'), 3200); redrawNow(); } catch (e) { toast(e.message, 3500); } } }));
  }
  // Home: shown while a newer plan waits and hasn't been put aside with "Not now".
  function card() {
    const p = pending();
    if (!p && st.locked && st.lockSnooze !== st.locked) return h('div', { class: 'card mt' }, h('div', { class: 'eyebrow', text: 'Plan update' }),
      h('div', { class: 'small', text: 'A plan update is waiting in your gist, but it’s locked with a passphrase this device doesn’t have.' }), unlockBox(),
      h('button', { class: 'btn sm ghost mt', text: 'Not now', onClick: () => { st.lockSnooze = st.locked; persist(); redrawNow(); } }));
    if (!p || st.snoozed === p.rev) return null;
    return h('div', { class: 'card mt' }, h('div', { class: 'eyebrow', text: `Plan update · revision ${p.rev}` }),
      h('div', { class: 'small muted', text: 'Nothing has changed yet. Applying it would do this:' }), list(p),
      h('div', { class: 'btngroup mt' },
        h('button', { class: 'btn primary', text: 'Apply', onClick: () => doApply(p) }),
        h('button', { class: 'btn ghost', text: 'Not now', onClick: () => { st.snoozed = p.rev; persist(); redrawNow(); toast('Left as it was — the update waits in Settings', 3200); } })));
  }
  async function take(text) {
    try { toast(offer(await readText(text), 'file'), 3600); redrawNow(); }
    catch (e) {
      if (!e.needPass) { toast(e.message, 4200); return; }
      const inp = h('input', { type: 'password', placeholder: 'Passphrase', autocomplete: 'off' });
      const sh = sheet(h('div', null, h('h2', { text: 'This plan is encrypted' }), h('p', { class: 'small muted', text: 'Enter the passphrase it was locked with. It stays on this device.' }), inp,
        h('button', { class: 'btn primary mt', text: 'Open', onClick: async () => { try { const msg = offer(await readText(text, inp.value), 'file'); sh.close(); toast(msg, 3600); redrawNow(); } catch (err) { toast(err.message, 3500); } } })));
    }
  }
  // Settings → Plan
  function settingsCard() {
    const a = applied(), p = pending();
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    fileIn.addEventListener('change', async () => { const f = fileIn.files[0]; if (f) await take(await f.text()); fileIn.value = ''; });
    const paste = () => {
      const ta = h('textarea', { placeholder: '{ "v": 1, "rev": 2, … }', style: { minHeight: '140px', fontFamily: 'monospace' } });
      const sh = sheet(h('div', null, h('h2', { text: 'Paste a plan' }), h('p', { class: 'small muted', text: 'Paste the text of a plan file. Nothing changes until you tap Apply.' }), ta,
        h('button', { class: 'btn primary mt', text: 'Read it', onClick: async () => { if (!ta.value.trim()) return; sh.close(); await take(ta.value.trim()); } })));
    };
    const tok = h('input', { type: 'password', placeholder: 'ghp_…', autocomplete: 'off', spellcheck: 'false' });
    const forgeCb = h('input', { type: 'checkbox', checked: !!P().settings().forgeRow });
    forgeCb.addEventListener('change', () => P().setSetting('forgeRow', forgeCb.checked));
    return h('div', { class: 'card mt' }, h('h2', { text: 'Plan' }),
      h('p', { class: 'small muted', text: 'A plan is a small private file that sets how many cards finish a day, the lesson time and its meeting link, days off from new cards, and reminders. A newer one shows what it would change first; nothing changes until you tap Apply.' }),
      h('div', { class: 'small', text: a ? `In use: revision ${a.rev}, applied ${new Date(a.at).toLocaleDateString(undefined, MD)}.` : 'No plan applied yet.' }),
      st.locked && !p ? h('div', { class: 'small mt' }, 'A plan update in your gist is locked with a passphrase this device doesn’t have.', unlockBox()) : null,
      p ? h('div', { class: 'mt' }, h('b', { text: `Revision ${p.rev} is waiting` }), list(p),
        h('div', { class: 'btngroup mt' }, h('button', { class: 'btn sm primary', text: 'Apply', onClick: () => doApply(p) }), h('button', { class: 'btn sm ghost', text: 'Discard it', onClick: () => { st.pending = null; persist(); redrawNow(); } }))) : null,
      h('div', { class: 'btngroup mt' },
        h('button', { class: 'btn', text: 'Import plan file', onClick: () => fileIn.click() }),
        h('button', { class: 'btn', text: 'Paste a plan', onClick: paste }),
        canUndo() ? h('button', { class: 'btn ghost', text: `Undo revision ${a.rev}`, onClick: async () => { if (await Canto.ui.confirmDlg(`Undo plan revision ${a.rev}? Your cards and history stay as they are.`, { ok: 'Undo it' })) { undo(); redrawNow(); toast('Back to how it was'); } } }) : null,
        fileIn),
      h('div', { class: 'divider' }),
      h('div', { class: 'small muted', text: st.token ? `GitHub is connected: Canto looks for ${FILE} in your gists when it opens and when you come back to it.${st.error ? ' Last try: ' + st.error : ''}` : `Optional: connect GitHub and Canto picks up ${FILE} from your secret gist by itself. Paste a token that has only the gist scope; it stays on this device.` }),
      st.token
        ? h('div', { class: 'btngroup mt' }, h('button', { class: 'btn sm', text: 'Check now', onClick: () => fetchGist({ loud: true }) }), h('button', { class: 'btn sm ghost', text: 'Disconnect', onClick: () => { delete st.token; delete st.gistId; delete st.locked; persist(); redrawNow(); } }))
        : h('div', { class: 'row mt' }, tok, h('button', { class: 'btn sm', text: 'Connect', onClick: async () => { if (!tok.value.trim()) return; st.token = tok.value.trim(); persist(); await fetchGist({ loud: true }); if (st.error) { delete st.token; persist(); } redrawNow(); } })),
      h('label', { class: 'toggle mt' }, forgeCb, ' Show “One PT exercise” (opens Forge) when a session ends'));
  }

  // ================= reminders =================
  const QUIET = [21, 8], AHEAD = 14;
  // type -> [label, on by default, Android channel name, when]
  const TYPES = {
    cards: ['Five cards', true, 'Daily cards', 'Once a day at 8:30 AM, unless a card is already graded that day or it’s a day off'],
    lesson: ['Lesson today', false, 'Lesson day', 'The morning of a lesson, unless lessons are paused'],
  };
  const bridge = () => window.CantoAndroid || null;
  const able = () => { const b = bridge(); return !!(b && typeof b.reminders === 'function'); };
  const rcfg = () => P().settings().reminders || { on: false, types: {} };
  const typeOn = (k) => { const t = rcfg().types || {}; return t[k] === undefined ? TYPES[k][1] : !!t[k]; };
  function setType(k, v) { const c = Object.assign({ on: false, types: {} }, rcfg()); c.types = Object.assign({}, c.types, { [k]: !!v }); P().setSetting('reminders', c); }
  function setOn(v) { P().setSetting('reminders', Object.assign({ types: {} }, rcfg(), { on: !!v })); }

  function build() {
    const today = Canto.ui.today(), now = Date.now(), items = [], n = Canto.game.floorAt(today);
    const act = P().load().activity || {};
    if (typeOn('cards')) for (let i = 0; i < AHEAD; i++) {
      const d = Canto.ui.addDays(today, i), a = act[d];
      if (off(d) || (a && Canto.game.cardsIn(a) > 0)) continue;
      const local = d + 'T08:30';
      if (new Date(local).getTime() > now) items.push({ id: 'cards-' + d, type: 'cards', local, title: `${n} cards`, text: `${n} cards finish the day. They’re on the widget too.`, route: '#/review', unlessGraded: true });
    }
    if (typeOn('lesson') && !Canto.lesson().paused) {
      let t = Canto.nextLesson(now);
      for (let i = 0; i < 3 && t && t.getTime() < now + AHEAD * 864e5; i++) {
        // the morning of the lesson, by the phone's own calendar
        const d = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
        const local = d + 'T09:00';
        if (new Date(local).getTime() > now && t.getHours() >= 10) items.push({ id: 'lesson-' + d, type: 'lesson', local, title: 'Lesson today', text: 'At ' + t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '. A few cards beforehand warm things up.', route: '#/sessions' });
        t = Canto.nextLesson(t.getTime() + 60000);
      }
    }
    return items;
  }
  const payload = () => ({ v: 1, on: !!rcfg().on, quiet: QUIET, channels: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v[2]])), items: rcfg().on ? build() : [] });
  let rTimer = null, rSig = '';
  function push(now) {
    if (!able() || !D().state.loaded) return;
    clearTimeout(rTimer);
    const send = () => { try { const s = JSON.stringify(payload()); if (s === rSig) return; rSig = s; bridge().reminders(s); } catch (e) { console.warn('reminders', e); } };
    if (now) send(); else rTimer = setTimeout(send, 900);
  }
  // The app answers the permission prompt through here.
  function granted(ok) {
    setOn(!!ok);
    if (ok) { push(true); toast('Reminders are on', 2600); } else toast('Notifications are blocked for Canto — allow them in Android’s settings, then switch this on again', 5200);
    if (location.hash.startsWith('#/settings')) redrawNow();
  }
  function remindCard() {
    const box = h('div', { class: 'card mt' }, h('h2', { text: 'Reminders' }));
    if (!able()) {
      box.append(h('p', { class: 'small muted', text: bridge() ? 'Reminders need the newer version of the Android app. Install it once (the link is in android/README.md on GitHub), then switch them on here.' : 'Reminders come from the Android app, which can notify you while Canto is closed. In a browser there’s nothing to switch on.' }));
      return box;
    }
    let info = {};
    try { info = JSON.parse(bridge().reminderInfo()); } catch (e) { info = {}; }
    const master = h('input', { type: 'checkbox', checked: !!rcfg().on });
    master.addEventListener('change', () => { if (!master.checked) { setOn(false); push(true); redrawNow(); return; } master.checked = false; bridge().askNotify(); });
    box.append(h('p', { class: 'small muted', text: 'A quiet nudge from the app, even when it’s closed. Never between 9 PM and 8 AM, at most one a day, and after three in a row go unanswered they stop until you next open Canto.' }),
      h('label', { class: 'toggle' }, master, h('b', { text: ' Reminders' })));
    if (rcfg().on) {
      for (const [k, v] of Object.entries(TYPES)) {
        const cb = h('input', { type: 'checkbox', checked: typeOn(k) });
        cb.addEventListener('change', () => { setType(k, cb.checked); push(true); });
        box.append(h('label', { class: 'toggle' }, cb, h('span', null, ' ' + v[0], h('div', { class: 'small muted', text: v[3] }))));
      }
      const paused = info.pausedUntil > Date.now();
      box.append(
        info.allowed === false ? h('div', { class: 'small mt', style: { color: 'var(--amber)' }, text: 'Notifications are blocked for Canto in Android’s settings, so nothing can arrive.' }) : null,
        paused ? h('div', { class: 'small mt', text: `Paused until ${new Date(info.pausedUntil).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}.` }) : null,
        h('div', { class: 'btngroup mt' },
          h('button', { class: 'btn sm', text: paused ? 'Resume now' : 'Pause for a week', onClick: () => { bridge().pauseReminders(paused ? 0 : 7); redrawNow(); } }),
          h('button', { class: 'btn sm', text: 'Test in 1 minute', onClick: () => { bridge().testReminder(60); toast('Close Canto now — a test reminder arrives in about a minute', 4200); } }),
          h('button', { class: 'btn sm', text: 'Test in 15 minutes', onClick: () => { bridge().testReminder(900); toast('A test reminder is set for about 15 minutes from now. It survives a restart.', 4200); } })),
        h('p', { class: 'small muted mt', text: 'Times can land a few minutes late: Android delivers them when it next wakes. A changed plan reaches the reminders the next time Canto is opened, and Android may stop reminders from an app that hasn’t been opened for a few months.' }));
    }
    return box;
  }

  // ================= word of the day =================
  function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  let pool = null;
  // Every word that makes a word card (the Vocabulary slides), in a fixed scrambled order, so a new unit slots in
  // without reshuffling what the coming days were going to show much.
  function words() {
    if (pool) return pool;
    pool = D().allVocab().filter((v) => v.deck === 'vocab' && v.zh && v.jp && v.en).map((v) => [hash('wotd:' + v.id), v]).sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1)).map((x) => x[1]);
    return pool;
  }
  const dayNo = (date) => Math.round(new Date(date + 'T00:00:00Z').getTime() / 864e5);
  function word(date = Canto.ui.today()) { const w = words(); return w.length ? w[((dayNo(date) % w.length) + w.length) % w.length] : null; }
  function wordEntry(date) {
    const v = word(date);
    if (!v) return null;
    const u = D().unit(v.unitId);
    let ex = null;
    // the shortest sentence the word appears in, if there is a short one
    try { ex = (D().examplesFor(v, 12) || []).map((x) => x.e || x.l || x).filter((x) => x && x.jp && x.jp.length <= 110).sort((a, b) => a.jp.length - b.jp.length)[0] || null; } catch (e) { ex = null; }
    const e = ex;
    return { d: date, id: v.id, zh: v.zh, jp: v.jp, en: v.en, unit: u ? 'Unit ' + u.number + ' · ' + u.title : '', ex: e && e.jp ? { zh: e.zh || '', jp: e.jp, en: e.en || '' } : null };
  }
  let wSig = '';
  function pushWords(now) {
    const b = bridge();
    if (!b || typeof b.words !== 'function' || !D().state.loaded) return;
    const send = () => {
      try {
        const today = Canto.ui.today(), list = [];
        for (let i = 0; i < 30; i++) { const e = wordEntry(Canto.ui.addDays(today, i)); if (e) list.push(e); }
        const s = JSON.stringify({ v: 1, words: list });
        if (s === wSig) return;
        wSig = s; b.words(s);
      } catch (e) { console.warn('words', e); }
    };
    if (now) send(); else setTimeout(send, 1200);
  }
  // Home card
  function wordCard() {
    const e = wordEntry(Canto.ui.today());
    if (!e) return null;
    const v = D().byId.vocab[e.id];
    return h('div', { class: 'card mt wotd', style: { cursor: 'pointer' }, onClick: () => Canto.views.wordSheet([v]) },
      h('div', { class: 'eyebrow', text: 'Word of the day · ' + e.unit }),
      h('div', { class: 'row', style: { alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' } }, h('span', { class: 'zh', style: { fontSize: '2rem' }, text: e.zh }), Canto.ui.jp(e.jp)),
      h('div', { text: e.en }),
      e.ex ? h('div', { class: 'small muted mt', text: (e.ex.zh ? e.ex.zh + ' · ' : '') + e.ex.jp + (e.ex.en ? ' — ' + e.ex.en : '') }) : null);
  }

  // Forge link shown when a session ends (Settings → Plan switches it on).
  function forgeRow() {
    if (!P().settings().forgeRow) return null;
    return h('a', { class: 'btn', href: Canto.native.on() ? 'forge://do/ptpick' : 'https://basdhaweio.github.io/forge/#/do/ptpick', target: Canto.native.on() ? null : '_blank', rel: 'noopener', text: '⚒️ One PT exercise' });
  }

  function start() { push(); pushWords(); if (st.token) setTimeout(() => fetchGist(), 1500); }

  return { check, changes, apply, undo, canUndo, offer, pending, applied, off, card, settingsCard, remindCard, readText, fetchGist,
    remind: { build, payload, push, granted, typeOn, setType, TYPES }, word, wordEntry, wordCard, pushWords, forgeRow, start };
})();
