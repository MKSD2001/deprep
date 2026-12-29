"use strict";
(() => {
const D = window.DATA, $ = (s, r = document) => r.querySelector(s), main = $("#main"), KEY = "de-prep-v1";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const strip = h => { const t = document.createElement("template"); t.innerHTML = h.replace(/<figcaption>.*?<\/figcaption>/gs, " ").replace(/<\/(p|li|td|th|pre|h\d)>/g, " "); return t.content.textContent.replace(/\s+/g, " ").trim(); };

/* ---------- saved progress ---------- */
const S = Object.assign({ done: {}, quiz: {}, cards: {}, path: {}, solved: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window: progress lasts for this visit */ } };
const doneIn = m => m.lessons.filter(l => S.done[m.id + "/" + l.t]).length;
const pct = m => Math.round(100 * (doneIn(m) + (S.quiz[m.id] ? S.quiz[m.id].best / m.quiz.length : 0)) / (m.lessons.length + 1));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
let tt; const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 1800); };

/* ---------- navigation ---------- */
const TOOLS = [["home", "Home"], ["path", "Study plan"], ["playground", "SQL playground"], ["flashcards", "Flashcards"], ["mock", "Mock interview"], ["compare", "Compare platforms"]];
const TABS = [["learn", "Learn"], ["cheat", "Cheat sheet"], ["traps", "Traps"], ["qa", "Interview Q&A"], ["quiz", "Quiz"]];
function nav(cur) {
  let h = "<b>Practice</b>" + TOOLS.map(([i, t]) => `<a href="#${i}"${cur === i ? ' aria-current="page"' : ""}>${t}</a>`).join(""), g = "";
  for (const m of D.modules) { if (m.group !== g) h += `<b>${g = m.group}</b>`; h += `<a href="#${m.id}-learn"${cur === m.id ? ' aria-current="page"' : ""}>${m.title}<small>${pct(m)}%</small></a>`; }
  $("#nav").innerHTML = h;
}

/* ---------- questions (quiz, mock, home puzzle share this) ---------- */
let Q = null; // {items, i, right, picked, order, mod, done}
const startQ = (items, extra) => { Q = { items, i: 0, right: 0, picked: null, ...extra }; prep(); };
const prep = () => { Q.picked = null; Q.order = shuffle(Q.items[Q.i].o.map((_, k) => k)); };
function qHTML(hd) {
  const it = Q.items[Q.i];
  return `<${hd}>${it.q}</${hd}>${it.code}<div class="opts">` + Q.order.map(k => {
    const c = Q.picked === null ? "" : it.o[k][1] ? "ok" : k === Q.picked ? "no" : "";
    return `<button data-act="pick" data-k="${k}" class="${c}"${Q.picked === null ? "" : " disabled"}><span>${it.o[k][0]}</span></button>`;
  }).join("") + "</div>" + (Q.picked === null ? "" : `<p class="exp"><b>${it.o[Q.picked][1] ? "Correct." : "Not quite."}</b>${it.e}</p>`);
}
function qBox() {
  const el = $("#qbox"); if (!el) return;
  if (Q.home) { el.innerHTML = qHTML("h2") + (Q.picked === null ? "" : `<button class="pri" data-act="next">Next trap</button>`); return; }
  if (Q.done) {
    const n = Q.items.length;
    el.innerHTML = `<p class="score">${Q.right} / ${n}</p><p>${Q.right === n ? "Every answer right." : Q.right / n >= .7 ? "Good. Review the ones you missed, then try again." : "Go back over the lessons and traps, then try again."}</p>` +
      (Q.missed.length ? `<h2>What you missed</h2>` + Q.missed.map(m => `<details><summary>${m.q}</summary><div>${m.code}<p><b>${m.o.find(o => o[1])[0]}</b></p><p>${m.e}</p></div></details>`).join("") : "") +
      `<p class="row" style="margin-top:24px"><button class="pri" data-act="again">Try again</button></p>`; return;
  }
  el.innerHTML = `<p>Question ${Q.i + 1} of ${Q.items.length}</p><div class="bar"><i style="width:${100 * Q.i / Q.items.length}%"></i></div>${qHTML("h2")}` + (Q.picked === null ? "" : `<button class="pri" data-act="next">${Q.i + 1 < Q.items.length ? "Next question" : "See score"}</button>`);
}

/* ---------- pages ---------- */
const P = {
  home() {
    const n = k => D.modules.reduce((a, m) => a + m[k].length, 0), next = D.modules.find(m => pct(m) < 100) || D.modules[0];
    startQ(shuffle(D.puzzles), { home: true });
    main.innerHTML = `<div class="hero"><div><h1>Crack the data engineer interview</h1><p class="lead">Short lessons, cheat sheets, traps and quizzes for SQL, Python, PySpark, Databricks, Snowflake, dbt and Fabric.</p>
      <p class="row"><a class="btn pri" href="#${next.id}-learn">${Object.keys(S.done).length ? "Continue" : "Start"} with ${next.title}</a><a class="btn" href="#playground">Open the SQL playground</a></p>
      <dl class="stats">${[[n("lessons"), "lessons"], [n("traps"), "traps"], [n("qa"), "interview answers"], [n("quiz"), "quiz questions"], [D.problems.length, "SQL problems"]].map(([a, b]) => `<div><dt>${b}</dt><dd>${a}</dd></div>`).join("")}</dl></div>
      <div class="panel" id="qbox"></div></div>
      <h2>Modules</h2><div class="mods">${D.modules.map(m => `<a href="#${m.id}-learn"><strong>${m.title}</strong><span>${m.blurb}</span><span>${doneIn(m)} of ${m.lessons.length} lessons<span class="bar" style="display:block;margin-top:6px"><i style="width:${pct(m)}%"></i></span></span></a>`).join("")}</div>
      <p style="margin-top:28px" class="noprint"><button data-act="reset">Reset my progress</button></p>`;
    qBox();
  },
  module(m, tab) {
    const body = {
      learn: () => `<ul class="toc">${m.lessons.map((l, i) => `<li><button data-act="jump" data-to="l${i}">${esc(l.t)}</button></li>`).join("")}</ul>` + m.lessons.map((l, i) => { const k = m.id + "/" + l.t; return `<section class="lesson" id="l${i}"><h2>${esc(l.t)}</h2>${l.h}<button data-act="done" data-k="${esc(k)}" aria-pressed="${!!S.done[k]}">${S.done[k] ? "Done. Undo" : "Mark as done"}</button></section>`; }).join("") + `<p class="row" style="margin-top:20px"><a class="btn pri" href="#${m.id}-quiz">Take the ${m.title} quiz</a></p>`,
      cheat: () => `<p class="noprint"><button data-act="print">Print this sheet</button></p><div class="cheat">${m.cheat.map(c => `<section><h2>${esc(c.t)}</h2><dl>${c.rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")}</dl></section>`).join("")}</div>`,
      traps: () => m.traps.map((t, i) => `<section class="trap" id="t${i}"><h2>${t.t}</h2><p>${t.y}</p><div class="two"><div class="w"><h3>Wrong</h3>${t.w}</div><div class="r"><h3>Right</h3>${t.r}</div></div></section>`).join(""),
      qa: () => `<p>Say your answer out loud first, then open it.</p>` + m.qa.map((q, i) => `<details id="q${i}"><summary>${q.q}</summary><div>${q.a}</div></details>`).join(""),
      quiz: () => { startQ(shuffle(m.quiz), { mod: m.id, missed: [] }); const b = S.quiz[m.id]; return `${b ? `<p>Your best score: ${b.best} of ${m.quiz.length}</p>` : ""}<div class="quiz" id="qbox"></div>`; }
    }[tab]();
    main.innerHTML = `<h1>${m.title}</h1><p class="lead">${m.blurb}</p><div class="tabs">${TABS.map(([i, t]) => `<a href="#${m.id}-${i}"${i === tab ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</div>${body}`;
    if (tab === "quiz") qBox();
    $(".tabs [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  },
  mock() {
    main.innerHTML = `<h1>Mock interview</h1><p class="lead">Ten random questions across the topics you choose.</p>
      <div class="row" style="margin:20px 0">${D.modules.map(m => `<label class="row"><input type="checkbox" name="mm" id="mm-${m.id}" value="${m.id}" checked style="width:20px;height:20px"> ${m.title}</label>`).join("")}</div>
      <p><button class="pri" data-act="mock">Start</button></p><div class="quiz" id="qbox"></div>`;
  },
  flashcards() {
    main.innerHTML = `<h1>Flashcards</h1><p class="lead">Every interview question as a card. Cards you know leave the pile.</p><p style="margin-top:20px"><label for="deck">Topic </label><select id="deck" style="min-height:44px;padding:8px;background:var(--bg);border:1px solid var(--rule);border-radius:6px"><option value="">All topics</option>${D.modules.map(m => `<option value="${m.id}">${m.title}</option>`).join("")}</select></p><div id="cardbox"></div>`;
    deal("");
  },
  compare() { main.innerHTML = `<h1>Compare platforms</h1><p class="lead">The same idea in Snowflake, Databricks and Fabric.</p>` + D.compare.map(s => `<section class="band"><h2>${esc(s.t)}</h2>${s.h}</section>`).join(""); },
  path() {
    let k = 0;
    main.innerHTML = `<h1>Study plan</h1><p class="lead">Four weeks at about an hour a day. Tick things off as you go.</p><div class="path">` + D.path.map(s => `<section class="band"><h2>${esc(s.t)}</h2>${s.h.replace(/<li>(.*?)<\/li>/g, (_, t) => { const id = "p" + k++; return `<li><label><input type="checkbox" id="${id}" data-act="tick"${S.path[id] ? " checked" : ""}><span>${t}</span></label></li>`; })}</section>`).join("") + "</div>";
  },
  search(q) {
    lastQ = q;
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = !w.length ? [] : index().map(e => { const t = e.t.toLowerCase(); return w.every(x => t.includes(x) || e.low.includes(x)) ? { e, s: w.filter(x => t.includes(x)).length } : null; }).filter(Boolean).sort((a, b) => b.s - a.s);
    const mk = s => esc(s).replace(new RegExp("(" + w.map(x => esc(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi"), "<mark>$1</mark>");
    main.innerHTML = `<h1>Search</h1><p class="lead">${w.length ? `${hits.length} result${hits.length === 1 ? "" : "s"} for “${esc(q)}”` : "Type in the box at the top."}</p>` + hits.slice(0, 60).map(({ e }) => {
      const p = Math.max(0, Math.min(...w.map(x => e.low.indexOf(x)).filter(x => x >= 0), 1e9) - 60), at = p === 1e9 - 60 ? 0 : p, s = (at ? "… " : "") + e.x.slice(at, at + 200).replace(at ? /^\S*\s/ : /^$/, "") + (e.x.length > at + 200 ? "…" : "");
      return `<div class="hit"><a href="#${e.r}" data-act="hit" data-to="${e.a}">${mk(e.t)}</a><p>${e.w}</p><p>${mk(s)}</p></div>`; }).join("") + (hits.length > 60 ? "<p>Showing the first 60. Add a word to narrow it down.</p>" : "");
  },
  playground
};
let IX; const index = () => IX ||= [
  ...D.modules.flatMap(m => [
    ...m.lessons.map((l, i) => ({ t: l.t, x: strip(l.h), r: m.id + "-learn", a: "l" + i, w: m.title + ", lesson" })),
    ...m.cheat.map(c => ({ t: c.t, x: c.rows.map(r => strip(r[0]) + ": " + strip(r[1])).join(" · "), r: m.id + "-cheat", a: "", w: m.title + ", cheat sheet" })),
    ...m.traps.map((t, i) => ({ t: strip(t.t), x: strip(t.y) + " " + strip(t.w + t.r), r: m.id + "-traps", a: "t" + i, w: m.title + ", trap" })),
    ...m.qa.map((q, i) => ({ t: strip(q.q), x: strip(q.a), r: m.id + "-qa", a: "q" + i, w: m.title + ", interview answer" }))]),
  ...D.compare.map(s => ({ t: s.t, x: strip(s.h), r: "compare", a: "", w: "Compare platforms" })),
  ...D.problems.map((p, i) => ({ t: p.t, x: strip(p.p), r: "playground", a: "prob" + i, w: "SQL problem, " + p.level }))
].map(e => ({ ...e, low: e.x.toLowerCase() }));

/* ---------- flashcards ---------- */
let F;
function deal(mod) {
  const all = D.modules.filter(m => !mod || m.id === mod).flatMap(m => m.qa.map(q => ({ ...q, m: m.title, k: m.id + "/" + strip(q.q) })));
  F = { mod, all, pile: shuffle(all.filter(c => !S.cards[c.k])), show: false }; card();
}
function card() {
  const c = F.pile[0], known = F.all.filter(x => S.cards[x.k]).length;
  $("#cardbox").innerHTML = `<p style="margin-top:16px">${known} of ${F.all.length} known</p><div class="bar" style="max-width:760px"><i style="width:${100 * known / F.all.length}%"></i></div>` + (c ?
    `<div class="panel card"><p>${c.m}</p><h2>${c.q}</h2>${F.show ? `<div class="ans">${c.a}</div>` : ""}</div><div class="row">${F.show ? `<button class="pri" data-act="know">I knew it</button><button data-act="later">Show me again</button>` : `<button class="pri" data-act="flip">Show answer</button><button data-act="later">Skip</button>`}</div>`
    : `<div class="panel card"><h2>You know every card in this pile.</h2></div>`) + (known ? `<p style="margin-top:20px"><button data-act="recard">Put known cards back</button></p>` : "");
}

/* ---------- SQL playground ---------- */
let SQL, db, cur = -1, pending = null; const drafts = {}, FREE = "SELECT d.dept_name, e.name, e.salary\nFROM employees e\nJOIN departments d ON d.dept_id = e.dept_id\nORDER BY e.salary DESC;";
const engine = () => SQL ? Promise.resolve(SQL) : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/sql-asm.js"; s.onload = () => window.initSqlJs().then(x => ok(SQL = x), no); s.onerror = () => no(new Error("Could not load vendor/sql-asm.js. Keep it next to index.html.")); document.head.append(s); });
const fresh = () => { const d = new SQL.Database(); d.run(D.seed); return d; };
function playground() {
  if (pending !== null) { if (typeof pending === "number") cur = pending; else { cur = -1; drafts[-1] = pending; } pending = null; }
  const p = D.problems[cur];
  main.innerHTML = `<h1>SQL playground</h1><p class="lead">A real database in your browser. It speaks SQLite, so <code>QUALIFY</code>, <code>MERGE</code> and <code>DATE_TRUNC</code> are not available here.</p>
    <div class="pg"><div><details class="schema"><summary>Tables and columns</summary><div>${[...D.seed.matchAll(/CREATE TABLE (\w+)\((.*?)\);/g)].map(m => `<code><b>${m[1]}</b> (${m[2].replace(/ (INTEGER|TEXT)/g, "")})</code>`).join("")}</div></details>
    <div class="plist"><button data-act="prob" data-i="-1" aria-pressed="${cur < 0}">Free practice</button>${D.problems.map((x, i) => `<button data-act="prob" data-i="${i}" aria-pressed="${i === cur}"><span>${i + 1}. ${esc(x.t)}</span><small>${x.level}, ${x.topic}${S.solved[x.t] ? ", solved" : ""}</small></button>`).join("")}</div></div>
    <div>${p ? `<h2 style="margin-bottom:10px">${esc(p.t)}</h2>${p.p}<p>Return the columns in the order asked. Names don’t matter${p.ordered ? ", but row order does" : ", and neither does row order"}.</p>` : `<h2 style="margin-bottom:10px">Free practice</h2><p>Write any query. Changes last until you reset the data.</p>`}
      <label for="sql" class="skip">SQL query</label><textarea id="sql" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <div class="row"><button class="pri" data-act="run">Run (Ctrl+Enter)</button>${p ? `<button data-act="check">Check answer</button><button data-act="hint">Hint</button><button data-act="sol">Show solution</button>` : ""}<button data-act="resetdb">Reset data</button></div><div id="out" aria-live="polite"></div></div></div>`;
  $("#sql").value = drafts[cur] ?? (p ? "" : FREE);
}
const grid = r => !r.length ? `<p>The query ran and returned no rows.</p>` : r.map(t => `<div class="tw res"><table><thead><tr>${t.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.values.slice(0, 200).map(v => `<tr>${v.map(c => `<td>${c === null ? '<span class="null">NULL</span>' : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table><p>${t.values.length} row${t.values.length === 1 ? "" : "s"}${t.values.length > 200 ? ", showing 200" : ""}</p></div>`).join("");
const msg = (c, t) => `<div class="msg ${c}">${t}</div>`;
async function exec(check) {
  const out = $("#out"), q = $("#sql").value; if (!q.trim()) { out.innerHTML = msg("bad", "Write a query first."); return; }
  if (!SQL) out.innerHTML = "<p>Loading the database…</p>";
  try {
    await engine(); db ||= fresh();
    if (!check) { out.innerHTML = grid(db.exec(q)); return; }
    const p = D.problems[cur], one = s => { const d = fresh(); try { return d.exec(s).at(-1); } finally { d.close(); } };
    const mine = one(q), want = one(p.sol), norm = r => { const a = (r?.values || []).map(v => JSON.stringify(v.map(c => typeof c === "number" ? Math.round(c * 100) / 100 : c))); return p.ordered ? a : a.sort(); };
    const a = norm(mine), b = norm(want);
    let m;
    if ((mine?.columns.length || 0) !== want.columns.length) m = `Expected ${want.columns.length} column${want.columns.length > 1 ? "s" : ""}, got ${mine?.columns.length || 0}.`;
    else if (a.length !== b.length) m = `Expected ${b.length} row${b.length > 1 ? "s" : ""}, got ${a.length}.`;
    else if (a.join() !== b.join()) m = p.ordered && [...a].sort().join() === [...b].sort().join() ? "Right rows, wrong order." : "Right shape, but some values differ.";
    if (!m) { S.solved[p.t] = 1; save(); $(`.plist [data-i="${cur}"] small`).textContent = `${p.level}, ${p.topic}, solved`; }
    out.innerHTML = (m ? msg("bad", m) : msg("good", "Correct.")) + grid(mine ? [mine] : []);
  } catch (e) { out.innerHTML = msg("bad", esc(e.message || e)); }
}

/* ---------- actions ---------- */
const A = {
  skip(b, e) { e.preventDefault(); main.focus(); },
  menu(b) { b.setAttribute("aria-expanded", $("#nav").classList.toggle("open")); },
  jump(b) { document.getElementById(b.dataset.to).scrollIntoView({ behavior: "smooth" }); },
  hit(b, e) { const t = b.dataset.to; if (t.startsWith("prob")) pending = +t.slice(4); else anchor = t; },
  done(b) { const k = b.dataset.k; S.done[k] ? delete S.done[k] : S.done[k] = 1; save(); b.setAttribute("aria-pressed", !!S.done[k]); b.textContent = S.done[k] ? "Done. Undo" : "Mark as done"; nav(now); },
  copy(b) { const t = b.closest("figure").querySelector("pre").textContent; const ok = () => toast("Copied"); const old = () => { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); const r = document.execCommand("copy"); a.remove(); r ? ok() : toast("Copy failed. Select the text instead."); }; navigator.clipboard ? navigator.clipboard.writeText(t).then(ok, old) : old(); },
  try(b) { pending = b.closest("figure").querySelector("pre").textContent; location.hash = "playground"; setTimeout(() => exec(false)); },
  print() { window.print(); },
  pick(b) { Q.picked = +b.dataset.k; const it = Q.items[Q.i]; if (it.o[Q.picked][1]) Q.right++; else Q.missed?.push(it); qBox(); $("#qbox [data-act=next]").focus({ preventScroll: true }); },
  next() { if (Q.home) { Q.i = (Q.i + 1) % Q.items.length; prep(); } else if (++Q.i >= Q.items.length) { Q.done = true; if (Q.mod) { const b = S.quiz[Q.mod]; S.quiz[Q.mod] = { best: Math.max(Q.right, b ? b.best : 0) }; save(); nav(now); } } else prep(); qBox(); },
  again() { startQ(shuffle(Q.items), { mod: Q.mod, missed: [] }); qBox(); },
  mock() { const on = [...document.querySelectorAll("[name=mm]:checked")].map(x => x.value), pool = D.modules.filter(m => on.includes(m.id)).flatMap(m => m.quiz); if (!pool.length) return toast("Choose at least one topic."); startQ(shuffle(pool).slice(0, 10), { missed: [] }); qBox(); $("#qbox").scrollIntoView({ behavior: "smooth" }); },
  flip() { F.show = true; card(); }, know() { S.cards[F.pile.shift().k] = 1; save(); F.show = false; card(); }, later() { F.pile.push(F.pile.shift()); F.show = false; card(); },
  recard() { F.all.forEach(c => delete S.cards[c.k]); save(); deal(F.mod); },
  tick(b) { b.checked ? S.path[b.id] = 1 : delete S.path[b.id]; save(); },
  prob(b) { drafts[cur] = $("#sql").value; cur = +b.dataset.i; const y = $(".plist").scrollTop; playground(); $(".plist").scrollTop = y; },
  run() { exec(false); }, check() { exec(true); },
  hint() { $("#out").innerHTML = `<p><b>Hint.</b> ${D.problems[cur].hint}</p>`; },
  sol() { $("#out").innerHTML = `<figure class="code"><figcaption><span>Solution</span><span><button data-act="copy">Copy</button></span></figcaption><pre tabindex="0"><code>${D.problems[cur].solh}</code></pre></figure>`; },
  async resetdb() { db?.close(); db = null; $("#out").innerHTML = "<p>Data is back to the start.</p>"; },
  reset(b) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Click again to erase all progress"; return; } for (const k of ["done", "quiz", "cards", "path", "solved"]) S[k] = {}; save(); route(); toast("Progress erased"); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b) A[b.dataset.act](b, e); });
document.addEventListener("change", e => { if (e.target.id === "deck") deal(e.target.value); });
document.addEventListener("input", e => { if (e.target.id === "sql") drafts[cur] = e.target.value; });
let st; $("#q").addEventListener("input", e => { clearTimeout(st); st = setTimeout(() => { if (location.hash !== "#search") location.hash = "search"; else P.search(e.target.value.trim()); }, 150); });
$("#searchform").addEventListener("submit", e => { e.preventDefault(); location.hash === "#search" ? P.search($("#q").value.trim()) : location.hash = "search"; });
document.addEventListener("keydown", e => {
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("#q").focus(); }
  if (e.target.id === "sql") { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); exec(false); } }
});

/* ---------- router ---------- */
let now, anchor = null, lastQ = "";
function route() {
  const h = location.hash.slice(1) || "home", i = h.lastIndexOf("-"), m = D.modules.find(x => x.id === (i < 0 ? h : h.slice(0, i))), tab = i < 0 ? "learn" : h.slice(i + 1);
  $("#nav").classList.remove("open"); $("#menu").setAttribute("aria-expanded", false);
  let title;
  if (m && TABS.some(t => t[0] === tab)) { nav(now = m.id); P.module(m, tab); title = m.title; }
  else if (h === "search") { nav(now = h); const q = $("#q").value.trim() || lastQ; if (!$("#q").value) $("#q").value = q; P.search(q); title = "Search"; }
  else { const t = TOOLS.find(t => t[0] === h) || TOOLS[0]; nav(now = t[0]); P[t[0]](); title = t[1]; }
  if (h !== "search") $("#q").value = "";
  document.title = (title === "Home" ? "" : title + " · ") + "Data engineer prep";
  scrollTo(0, 0);
  if (anchor) { const el = document.getElementById(anchor); anchor = null; if (el) { if (el.tagName === "DETAILS") el.open = true; el.scrollIntoView(); } }
}
addEventListener("hashchange", route); route();
})();
