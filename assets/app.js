/* Geo Course web app: static, no build step. Progress lives in localStorage and,
   optionally, syncs to progress/progress.json in this GitHub repo. */
(function () {
  "use strict";
  const LS_KEY = "geo-progress-v1";
  const LS_SET = "geo-settings-v1";
  const $app = document.getElementById("app");
  let CUR = null;            // curriculum.json
  let PUB = {};              // id -> published entry from content/index.json
  const LESSON_CACHE = {};
  let P = loadLocal();       // progress
  let S = JSON.parse(localStorage.getItem(LS_SET) || "{}");
  let map = null;

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayStr = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const fmtDate = (s) => new Date(s + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const pct = (x) => Math.round(x * 100) + "%";
  const passMark = () => (CUR && CUR.passMark) || 0.7;
  function emptyProgress() { return { version: 1, attempts: {}, read: {}, updatedAt: null }; }
  function loadLocal() { try { return Object.assign(emptyProgress(), JSON.parse(localStorage.getItem(LS_KEY) || "{}")); } catch (e) { return emptyProgress(); } }
  function saveLocal() { P.updatedAt = new Date().toISOString(); localStorage.setItem(LS_KEY, JSON.stringify(P)); }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function allLessons() {
    const out = [Object.assign({ week: 0, region: "Welcome", lo: "ALL", focus: "Baseline" }, CUR.baseline)];
    CUR.weeks.forEach((w) => w.lessons.forEach((l) => out.push(Object.assign({ week: w.week, region: w.region }, l))));
    return out;
  }
  const findLesson = (id) => allLessons().find((l) => l.id === id);

  function mergeProgress(a, b) {
    const out = emptyProgress();
    [a, b].forEach((p) => {
      if (!p) return;
      Object.entries(p.attempts || {}).forEach(([id, list]) => {
        const cur = out.attempts[id] || [];
        list.forEach((at) => { if (!cur.some((x) => x.ts === at.ts)) cur.push(at); });
        cur.sort((x, y) => x.ts.localeCompare(y.ts));
        out.attempts[id] = cur;
      });
      Object.entries(p.read || {}).forEach(([id, ts]) => { if (!out.read[id] || ts < out.read[id]) out.read[id] = ts; });
    });
    out.updatedAt = [a && a.updatedAt, b && b.updatedAt].filter(Boolean).sort().pop() || null;
    return out;
  }

  // ---------- scoring ----------
  function best(id) { const l = P.attempts[id] || []; return l.length ? l.reduce((m, a) => (a.score / a.total > m.score / m.total ? a : m)) : null; }
  function status(l) {
    const today = todayStr();
    const pub = !!PUB[l.id];
    const b = best(l.id);
    if (b) return b.score / b.total >= passMark() ? "pass" : "fail";
    if (!pub || l.date > today) return "lock";
    if (l.date < today) return "due";
    return "new";
  }
  const BADGE = { pass: ["b-pass", "Passed"], fail: ["b-fail", "Retake"], due: ["b-due", "Catch up"], new: ["b-new", "New today"], lock: ["b-lock", "Upcoming"] };
  function badge(l) { const s = status(l); const b = best(l.id); const [c, t] = BADGE[s]; return `<span class="badge ${c}">${t}${b ? " · " + b.score + "/" + b.total : ""}</span>`; }

  function summary() {
    const lessons = allLessons();
    let sc = 0, tot = 0, passed = 0, attempted = 0;
    const byLO = {}, byWeek = {};
    lessons.forEach((l) => {
      const b = best(l.id); if (!b) return;
      attempted++; if (b.score / b.total >= passMark()) passed++;
      sc += b.score; tot += b.total;
      Object.entries(b.byLO || {}).forEach(([lo, [c, t]]) => { byLO[lo] = byLO[lo] || [0, 0]; byLO[lo][0] += c; byLO[lo][1] += t; });
      const w = byWeek[l.week] = byWeek[l.week] || [0, 0]; w[0] += b.score; w[1] += b.total;
    });
    // weak concepts: missed, and not answered correctly on a later attempt
    const concepts = {};
    const all = [];
    Object.entries(P.attempts).forEach(([id, list]) => list.forEach((a) => all.push(a)));
    all.sort((x, y) => x.ts.localeCompare(y.ts)).forEach((a) => (a.results || []).forEach((r) => {
      if (!r.concept) return;
      const c = concepts[r.concept] = concepts[r.concept] || { misses: 0, last: true, region: a.region || "" };
      if (!r.correct) c.misses++;
      c.last = r.correct;
    }));
    const weak = Object.entries(concepts).filter(([, v]) => !v.last).sort((a, b) => b[1].misses - a[1].misses).map(([k, v]) => ({ concept: k, misses: v.misses }));
    const released = lessons.filter((l) => PUB[l.id] && l.date <= todayStr());
    const catchup = released.filter((l) => ["due", "fail", "new"].includes(status(l)));
    return { score: sc, total: tot, avg: tot ? sc / tot : null, passed, attempted, byLO, byWeek, weak, released: released.length, catchup };
  }

  // ---------- GitHub sync ----------
  function repoInfo() {
    if (S.owner && S.repo) return { owner: S.owner, repo: S.repo };
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    const repo = location.pathname.split("/").filter(Boolean)[0];
    return m && repo ? { owner: m[1], repo } : { owner: "tsingsgits", repo: "geo-course" };
  }
  const b64e = (s) => btoa(unescape(encodeURIComponent(s)));
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/\n/g, ""))));
  async function ghGet() {
    const { owner, repo } = repoInfo();
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/progress/progress.json?ref=main`, { headers: { Authorization: "Bearer " + S.token, Accept: "application/vnd.github+json" }, cache: "no-store" });
    if (r.status === 404) return { sha: null, data: null };
    if (!r.ok) throw new Error("GitHub read failed: " + r.status);
    const j = await r.json();
    return { sha: j.sha, data: JSON.parse(b64d(j.content)) };
  }
  async function pullRemote() {
    try {
      let data = null;
      if (S.token) data = (await ghGet()).data;
      else { const r = await fetch("progress/progress.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) data = await r.json(); }
      if (data) { P = mergeProgress(P, data); saveLocal(); }
    } catch (e) { console.warn(e); }
  }
  let syncing = null;
  async function pushRemote() {
    if (!S.token) return { ok: false, msg: "Sync is off (no token)." };
    if (syncing) return syncing;
    syncing = (async () => {
      for (let i = 0; i < 3; i++) {
        try {
          const { sha, data } = await ghGet();
          P = mergeProgress(P, data); saveLocal();
          const out = Object.assign({}, P, { summary: Object.assign(summary(), { catchup: summary().catchup.map((l) => l.id) }) });
          const { owner, repo } = repoInfo();
          const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/progress/progress.json`, {
            method: "PUT", headers: { Authorization: "Bearer " + S.token, Accept: "application/vnd.github+json" },
            body: JSON.stringify({ message: "progress: update scores", content: b64e(JSON.stringify(out, null, 1)), sha: sha || undefined, branch: "main" }),
          });
          if (r.ok) { S.lastSync = new Date().toISOString(); localStorage.setItem(LS_SET, JSON.stringify(S)); return { ok: true, msg: "Synced to GitHub." }; }
          if (r.status !== 409 && r.status !== 422) return { ok: false, msg: "GitHub write failed: " + r.status };
        } catch (e) { return { ok: false, msg: String(e.message || e) }; }
      }
      return { ok: false, msg: "GitHub write conflict; try again." };
    })();
    const res = await syncing; syncing = null; return res;
  }

  // ---------- data loading ----------
  async function getJSON(u) { const r = await fetch(u + (u.includes("?") ? "&" : "?") + "v=" + Date.now(), { cache: "no-store" }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }
  async function getLesson(id) { if (!LESSON_CACHE[id]) LESSON_CACHE[id] = await getJSON("content/lessons/" + id + ".json"); return LESSON_CACHE[id]; }

  // ---------- views ----------
  function viewHome() {
    const s = summary();
    const all = allLessons();
    const today = todayStr();
    const next = all.find((l) => l.date >= today && PUB[l.id] && status(l) !== "pass") || all.find((l) => l.date >= today);
    let h = `<h1>Geography & Geopolitics</h1><p class="muted">${esc(CUR.title)} · started ${fmtDate(CUR.startDate)}</p>
    <div class="kpis">
      <div class="kpi"><b>${s.avg == null ? "–" : pct(s.avg)}</b><span>Running score (${s.score}/${s.total})</span></div>
      <div class="kpi"><b>${s.passed}/${s.attempted}</b><span>Quizzes passed</span></div>
      <div class="kpi"><b>${s.released}/91</b><span>Lessons released</span></div>
      <div class="kpi"><b>${s.catchup.length}</b><span>To catch up / retake</span></div>
    </div>`;
    if (next) h += `<div class="card"><h2>${PUB[next.id] && next.date <= today ? "Today" : "Next up"}</h2>${rowHTML(next)}</div>`;
    if (s.catchup.length) h += `<div class="card"><h2>Catch up & retakes</h2><p class="muted">Released lessons you haven't passed yet. Work through them in any order.</p>${s.catchup.map(rowHTML).join("")}</div>`;
    h += `<h2 style="margin-top:22px">Course map</h2>`;
    h += weekHTML({ week: 0, region: "Welcome & baseline", lessons: [Object.assign({ week: 0 }, CUR.baseline, { focus: "Baseline quiz" })] }, true);
    CUR.weeks.forEach((w) => { const open = w.lessons.some((l) => l.date <= today) && w.lessons.some((l) => l.date >= today); h += weekHTML(w, open); });
    $app.innerHTML = h;
  }
  function rowHTML(l) {
    const st = status(l), title = (PUB[l.id] && PUB[l.id].title) || l.focus || l.title;
    const inner = `<span class="t">${l.week ? "Wk " + l.week + " · Day " + l.day + " · " : ""}${esc(title)}<small>${fmtDate(l.date)}${l.lo && l.lo !== "ALL" ? " · " + l.lo + " " + esc(CUR.los[l.lo] || "") : ""}</small></span>${badge(l)}`;
    return st === "lock" ? `<div class="lrow">${inner}</div>` : `<a class="lrow" href="#/lesson/${l.id}">${inner}</a>`;
  }
  function weekHTML(w, open) {
    const ls = w.lessons.map((l) => Object.assign({ week: w.week, region: w.region }, l));
    const done = ls.filter((l) => status(l) === "pass").length;
    return `<details class="week" ${open ? "open" : ""}><summary><span>${w.week ? "Week " + w.week + ": " : ""}${esc(w.region)}</span><small>${done}/${ls.length} passed</small></summary>${ls.map(rowHTML).join("")}</details>`;
  }

  async function viewLesson(id) {
    const meta = findLesson(id);
    if (!meta) { $app.innerHTML = `<div class="card">Lesson not found. <a href="#/">Back to course</a></div>`; return; }
    if (!PUB[id]) { $app.innerHTML = `<div class="card"><h2>Not released yet</h2><p>This lesson unlocks on ${fmtDate(meta.date)}.</p><a href="#/">Back to course</a></div>`; return; }
    let L;
    try { L = await getLesson(id); } catch (e) { $app.innerHTML = `<div class="card">Couldn't load this lesson (${esc(e.message)}).</div>`; return; }
    if (!P.read[id]) { P.read[id] = new Date().toISOString(); saveLocal(); }
    const s = summary();
    let h = `<p class="muted"><a href="#/">← Course</a> · ${meta.week ? `Week ${meta.week} of 18 · Lesson ${meta.lesson} of 90` : "Welcome"} · running score ${s.avg == null ? "–" : pct(s.avg)}</p>
      <h1>${esc(L.title)}</h1><p class="muted">${esc(L.region || meta.region)} · ${fmtDate(meta.date)}${L.loLabel ? " · " + esc(L.loLabel) : ""}</p>`;
    if (L.catchup) h += `<div class="card catchup"><h2>5-minute catch-up</h2>${L.catchup}</div>`;
    if (L.intro) h += `<div class="card">${L.intro}</div>`;
    if (L.map) h += `<div class="card"><h2>Map</h2><div id="map"></div><p class="muted" style="font-size:13px">Tap a marker for a note.</p></div>`;
    if (L.mentalMap) h += `<div class="card"><h2>Mental map</h2><div class="mental">${esc(L.mentalMap)}</div></div>`;
    if (L.lessonHtml) h += `<div class="card"><h2>The lesson</h2>${L.lessonHtml}</div>`;
    if (L.keyFacts && L.keyFacts.length) h += `<div class="card"><h2>3 facts to memorize</h2><ol class="facts">${L.keyFacts.map((f) => `<li>${f}</li>`).join("")}</ol></div>`;
    if (L.whyItMatters) h += `<div class="card"><h2>Why it matters</h2><div class="why">${L.whyItMatters}</div></div>`;
    if (L.recap && L.recap.length) h += `<div class="card"><h2>Weekly recap</h2><ul>${L.recap.map((f) => `<li>${f}</li>`).join("")}</ul></div>`;
    if (L.news && L.news.length) h += `<div class="card"><h2>In the news</h2><ul class="news">${L.news.map((n) => `<li><b>${esc(n.date)}</b> · ${esc(n.title)}. ${esc(n.summary || "")} <a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.source)}</a></li>`).join("")}</ul></div>`;
    if (L.readMore && L.readMore.length) h += `<div class="card"><h2>Read more</h2><ul>${L.readMore.map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a> <span class="muted">(${esc(r.source)})</span></li>`).join("")}</ul></div>`;
    h += `<div class="card" id="quizcard"></div>`;
    $app.innerHTML = h;
    if (L.map) drawMap(L.map);
    renderQuiz(meta, L, false);
  }

  function drawMap(m) {
    if (!window.L) { document.getElementById("map").outerHTML = `<p class="muted">Map couldn't load.</p>`; return; }
    if (map) { map.remove(); map = null; }
    map = window.L.map("map", { scrollWheelZoom: false }).setView(m.center, m.zoom || 3);
    window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 10, attribution: "© OpenStreetMap" }).addTo(map);
    (m.markers || []).forEach((k) => window.L.marker([k.lat, k.lng]).addTo(map).bindPopup(`<b>${esc(k.name)}</b><br>${esc(k.note || "")}`));
  }

  function renderQuiz(meta, L, retake) {
    const box = document.getElementById("quizcard");
    const prev = P.attempts[meta.id] || [];
    if (!L.quiz || !L.quiz.length) { box.innerHTML = ""; return; }
    if (prev.length && !retake) { showResult(meta, L, prev[prev.length - 1]); return; }
    const kind = L.kind === "section" ? "Section quiz" : L.kind === "baseline" ? "Baseline quiz" : "Quiz";
    const order = L.quiz.map((q) => (prev.length ? shuffle(q.options.map((_, i) => i)) : q.options.map((_, i) => i)));
    let h = `<h2>${kind} · ${L.quiz.length} questions</h2><p class="muted">Pass mark ${pct(passMark())}. ${prev.length ? "Retake: answer options are shuffled." : "Pick one answer per question, then submit."}</p><form id="qf">`;
    L.quiz.forEach((q, qi) => {
      h += `<div class="q"><div class="qt">${qi + 1}. ${esc(q.q)}<span class="tag">${esc(q.tag || q.lo || "")}</span></div>`;
      order[qi].forEach((oi, pos) => { h += `<label class="opt"><input type="radio" name="q${qi}" value="${oi}"><span><b>${"ABCD"[pos]}.</b> ${esc(q.options[oi])}</span></label>`; });
      h += `</div>`;
    });
    h += `<p id="qmsg" class="muted"></p><button class="btn" type="submit">Submit & grade</button></form>`;
    box.innerHTML = h;
    document.getElementById("qf").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const ans = L.quiz.map((_, qi) => (fd.get("q" + qi) == null ? null : +fd.get("q" + qi)));
      const blank = ans.filter((a) => a == null).length;
      if (blank) { document.getElementById("qmsg").textContent = `${blank} question${blank > 1 ? "s" : ""} unanswered.`; return; }
      const results = L.quiz.map((q, qi) => ({ qid: q.id || "q" + (qi + 1), lo: q.lo || "", concept: q.concept || "", chosen: ans[qi], correct: ans[qi] === q.answer }));
      const byLO = {};
      results.forEach((r) => { if (!r.lo) return; byLO[r.lo] = byLO[r.lo] || [0, 0]; byLO[r.lo][1]++; if (r.correct) byLO[r.lo][0]++; });
      const score = results.filter((r) => r.correct).length;
      const at = { ts: new Date().toISOString(), lesson: meta.id, week: meta.week, region: meta.region, score, total: results.length, passed: score / results.length >= passMark(), byLO, results, order: order };
      P.attempts[meta.id] = (P.attempts[meta.id] || []).concat([at]);
      saveLocal();
      showResult(meta, L, at);
      const s = document.getElementById("syncmsg");
      if (S.token) { s.textContent = "Saving to GitHub…"; const r = await pushRemote(); s.textContent = r.msg; }
      else s.innerHTML = `Saved on this device. <a href="#/settings">Turn on sync</a> to keep progress across devices and let your daily emails adapt to your weak spots.`;
    });
  }

  function showResult(meta, L, at) {
    const box = document.getElementById("quizcard");
    const n = (P.attempts[meta.id] || []).length;
    const b = best(meta.id);
    const ok = at.score / at.total >= passMark();
    let h = `<div class="result ${ok ? "pass" : "fail"}"><b>${at.score}/${at.total} · ${pct(at.score / at.total)}</b>${ok ? "PASS ✅" : "NOT YET ❌ (need " + pct(passMark()) + ")"}<div style="font-size:13px;margin-top:4px">Attempt ${n} · best ${b.score}/${b.total} · ${new Date(at.ts).toLocaleString()}</div></div>`;
    if (Object.keys(at.byLO || {}).length > 1) {
      h += `<h3>Score by learning objective</h3><table>${Object.entries(at.byLO).map(([lo, [c, t]]) => `<tr><td>${lo} ${esc(CUR.los[lo] || "")}</td><td>${c}/${t}</td><td>${c / t < passMark() ? '<span class="badge b-fail">below 70%</span>' : '<span class="badge b-pass">OK</span>'}</td></tr>`).join("")}</table>`;
    }
    h += `<h3>Answer key</h3>`;
    L.quiz.forEach((q, qi) => {
      const r = at.results[qi] || {};
      const ord = (at.order && at.order[qi]) || q.options.map((_, i) => i);
      h += `<div class="q"><div class="qt">${qi + 1}. ${esc(q.q)}</div>`;
      ord.forEach((oi, pos) => {
        const cls = oi === q.answer ? "correct" : oi === r.chosen ? "wrong" : "";
        h += `<div class="opt ${cls}"><span><b>${"ABCD"[pos]}.</b> ${esc(q.options[oi])}${oi === q.answer ? " ✓" : oi === r.chosen ? " ✗ your answer" : ""}</span></div>`;
      });
      h += `<div class="expl">${esc(q.explanation || "")}</div></div>`;
    });
    h += `<p id="syncmsg" class="muted"></p><div class="row"><button class="btn" id="retake">Retake quiz</button><a class="btn secondary" href="#/">Back to course</a></div>`;
    box.innerHTML = h;
    document.getElementById("retake").onclick = () => { renderQuiz(meta, L, true); box.scrollIntoView({ behavior: "smooth" }); };
  }

  function viewProgress() {
    const s = summary();
    let h = `<h1>Report card</h1><p class="muted">Based on your best attempt at each quiz. Pass mark ${pct(passMark())}.</p>
      <div class="kpis"><div class="kpi"><b>${s.avg == null ? "–" : pct(s.avg)}</b><span>Overall (${s.score}/${s.total})</span></div>
      <div class="kpi"><b>${s.passed}</b><span>Quizzes passed</span></div><div class="kpi"><b>${s.attempted - s.passed}</b><span>Need a retake</span></div></div>`;
    h += `<div class="card"><h2>By learning objective</h2><table>${["LO1", "LO2", "LO3", "REV"].map((lo) => { const v = s.byLO[lo]; return `<tr><td>${lo} ${esc(CUR.los[lo])}</td><td style="width:40%">${v ? `<div class="bar"><i style="width:${(100 * v[0]) / v[1]}%"></i></div>` : ""}</td><td>${v ? v[0] + "/" + v[1] + " · " + pct(v[0] / v[1]) : "–"}</td></tr>`; }).join("")}</table></div>`;
    h += `<div class="card"><h2>By region</h2><table>${[{ week: 0, region: "Baseline" }].concat(CUR.weeks).map((w) => { const v = s.byWeek[w.week]; return `<tr><td>${w.week ? "Wk " + w.week + " · " : ""}${esc(w.region)}</td><td>${v ? v[0] + "/" + v[1] + " · " + pct(v[0] / v[1]) : '<span class="muted">–</span>'}</td></tr>`; }).join("")}</table></div>`;
    h += `<div class="card"><h2>Weak concepts</h2>${s.weak.length ? `<p class="muted">Missed and not yet answered correctly since. These feed the review questions in your daily lessons.</p><ol>${s.weak.slice(0, 15).map((w) => `<li>${esc(w.concept)} <span class="muted">(missed ${w.misses}×)</span></li>`).join("")}</ol>` : `<p class="muted">None yet.</p>`}</div>`;
    h += `<div class="card"><h2>Attempt log</h2><table><tr><th>Date</th><th>Lesson</th><th>Score</th><th></th></tr>${Object.values(P.attempts).flat().sort((a, b) => b.ts.localeCompare(a.ts)).map((a) => `<tr><td>${new Date(a.ts).toLocaleDateString()}</td><td><a href="#/lesson/${a.lesson}">${esc((PUB[a.lesson] && PUB[a.lesson].title) || a.lesson)}</a></td><td>${a.score}/${a.total}</td><td>${a.passed ? '<span class="badge b-pass">Pass</span>' : '<span class="badge b-fail">Fail</span>'}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">No attempts yet.</td></tr>'}</table></div>`;
    $app.innerHTML = h;
  }

  function viewSettings() {
    const { owner, repo } = repoInfo();
    $app.innerHTML = `<h1>Sync progress</h1>
    <div class="card"><p>Your scores are always saved in this browser. To keep them in sync across your phone and computer, and to let each daily email grade your last quiz and pick review questions from your weak spots, save them to <code>progress/progress.json</code> in <a href="https://github.com/${owner}/${repo}" target="_blank" rel="noopener">${owner}/${repo}</a>.</p>
    <ol><li>Create a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a>: Repository access → <b>Only select repositories → ${repo}</b>; Permissions → <b>Contents: Read and write</b>. Nothing else.</li>
    <li>Paste it below on each device you use. It stays in this browser only.</li></ol>
    <input type="password" id="tok" placeholder="github_pat_…" value="${esc(S.token || "")}">
    <div class="row" style="margin-top:10px"><button class="btn" id="save">Save & sync now</button><button class="btn secondary" id="clear">Remove token</button></div>
    <p id="smsg" class="muted">${S.lastSync ? "Last synced " + new Date(S.lastSync).toLocaleString() : S.token ? "" : "Sync is off."}</p></div>
    <div class="card"><h2>Backup</h2><div class="row"><button class="btn secondary" id="exp">Download progress (.json)</button><label class="btn secondary">Import…<input type="file" id="imp" accept=".json" hidden></label></div></div>`;
    document.getElementById("save").onclick = async () => {
      S.token = document.getElementById("tok").value.trim(); localStorage.setItem(LS_SET, JSON.stringify(S));
      const m = document.getElementById("smsg"); m.textContent = "Syncing…"; const r = await pushRemote(); m.textContent = r.msg;
    };
    document.getElementById("clear").onclick = () => { delete S.token; localStorage.setItem(LS_SET, JSON.stringify(S)); viewSettings(); };
    document.getElementById("exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: "application/json" })); a.download = "geo-progress.json"; a.click(); };
    document.getElementById("imp").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; P = mergeProgress(P, JSON.parse(await f.text())); saveLocal(); document.getElementById("smsg").textContent = "Imported and merged."; };
  }

  // ---------- router ----------
  async function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const [v, id] = h.split("/");
    window.scrollTo(0, 0);
    if (v === "lesson" && id) return viewLesson(id);
    if (v === "progress") return viewProgress();
    if (v === "settings") return viewSettings();
    return viewHome();
  }

  (async function init() {
    try {
      CUR = await getJSON("content/curriculum.json");
      const idx = await getJSON("content/index.json");
      (idx.published || []).forEach((p) => (PUB[p.id] = p));
    } catch (e) { $app.innerHTML = `<div class="card">Couldn't load the course (${esc(e.message)}).</div>`; return; }
    await pullRemote();
    window.addEventListener("hashchange", route);
    route();
  })();
})();
