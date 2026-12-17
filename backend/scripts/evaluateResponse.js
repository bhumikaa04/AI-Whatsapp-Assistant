//
// Runs your labeled CSV (replyly-evaluation-system-A-updated.csv) through an exact replica of
// retrieval.service.js (Tier 1 + Tier 2), fills the "actual_*" columns, and sweeps thresholds.
// No MongoDB connection is needed.
//
// USAGE (from backend/):
//   node scripts/evaluateRetrieval.js --faqs scripts/faqs_export.json     <- BEST: real FAQs + keywords from your DB
//   node scripts/evaluateRetrieval.js                                      <- fallback: rebuilds FAQs from the CSV (NO keywords)
//   node scripts/evaluateRetrieval.js --dry                                <- toy embeddings, only to test the script
//   node scripts/evaluateRetrieval.js --faqs scripts/faqs_export.json --fix   <- same test, IMPROVED pipeline (compare with the run above)
//   options: --csv <path>  --short 0.45  --long 0.55  --out <path>  --verbose  --fix  --margin 0.04  --embed-answer  --multi-vector
//
// FAQ export (any one of these):
//   MongoDB Compass -> faqs collection -> filter { expertSystemID: ObjectId("696cdf9056d9c2c9f701ba32") } -> Export -> JSON
//   mongoexport --uri "<your uri>" --collection faqs --query '{"expertSystemID":{"$oid":"696cdf9056d9c2c9f701ba32"}}' --out scripts/faqs_export.json

const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const { normalize } = require("../utils/normalize");
const { cosineSimilarity } = require("../utils/cosineSimilarity");

// ------------------------------------------------------------------ args
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? def : process.argv[i + 1];
};
const flag = (name) => process.argv.includes(name);
const DRY = flag("--dry");
const VERBOSE = flag("--verbose");
const CSV_PATH = arg("--csv", path.join(__dirname, "replyly_evaluation_updated.csv"));
const FAQ_PATH = arg("--faqs", null);
const OUT_PATH = arg("--out", path.join(__dirname, "evaluation_results4.csv"));
const SHORT_T = parseFloat(arg("--short", "0.45")); // <= 3 words (your current value)
const LONG_T = parseFloat(arg("--long", "0.55")); // > 3 words  (your current value)
const EMBED_ANSWER = flag("--embed-answer"); // index "question + answer" text instead of the question alone (tests whether answers help paraphrase matching)
const MULTI = flag("--multi-vector"); // each FAQ gets TWO vectors (question, question+answer); score uses the better one. Avoids the dilution of --embed-answer.
const FIX = flag("--fix"); // test the IMPROVED pipeline (see "FIXED PIPELINE" below) instead of production's current one
const MARGIN = parseFloat(arg("--margin", "0")); // --fix only: top score must beat the best *different* answer by this much

// ------------------------------------------------------------------ tiny CSV reader/writer
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  const header = rows.shift();
  return { header, data: rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""]))) };
}
const csvCell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ------------------------------------------------------------------ embeddings
let embed;
if (DRY) {
  embed = async (text) => {
    const v = new Array(64).fill(0);
    for (const w of text.split(/\s+/).filter(Boolean)) {
      let h = 0;
      for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 64;
      v[h] += 1;
    }
    const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    return v.map((x) => x / n);
  };
} else {
  embed = require("../services/embedding.service").generateEmbedding;
}

// ------------------------------------------------------------------ pipeline replica (copied from production code)
function isLowSignalMessage(text) {
  const n = normalize(text);
  if (!n) return true;
  const low = ["ok", "okay", "thanks", "thank you", "bye", "hi", "hello", "hey", "peeps"];
  return n.split(/\s+/).every((w) => low.includes(w));
}
const simCos = (qv, f) =>
  f.vec2 ? Math.max(cosineSimilarity(qv, f.vec), cosineSimilarity(qv, f.vec2)) : cosineSimilarity(qv, f.vec);
function hasWordOverlap(q1, q2) {
  const w1 = q1.split(/\s+/).filter((w) => w.length > 2);
  const w2 = q2.split(/\s+/).filter((w) => w.length > 2);
  return w1.some((w) => w2.includes(w));
}
function tier1(db, q) {
  const tokens = new Set(q.split(/\s+/).filter((w) => w.length > 2));
  for (const f of db) {
    if (!f.normQ) continue;
    if (f.normQ === q) return { faq: f, how: "exact_faq_match" };
    if ((f.normQ.length >= 4 && q.includes(f.normQ)) || (q.length >= 4 && f.normQ.includes(q)))
      return { faq: f, how: "substring_faq_match" };
    const hit = f.keywords.find((kw) => tokens.has(kw) || (kw.length >= 3 && q.includes(kw)));
    if (hit && f.keywords.length > 0) return { faq: f, how: `keyword_faq_match(${hit})` };
  }
  return null;
}
function tier2(db, q, qVec) {
  const tokens = new Set(q.split(/\s+/).filter((w) => w.length > 2));
  return db
    .map((f) => {
      const cos = simCos(qVec, f);
      let score = cos;
      if (hasWordOverlap(q, f.normQ)) score += 0.08;
      if (f.keywords.find((kw) => tokens.has(kw) || q.includes(kw))) score += 0.15;
      return { faq: f, cos, score };
    })
    .sort((a, b) => b.score - a.score);
}

// ------------------------------------------------------------------ FIXED PIPELINE (opt-in with --fix)
// Fixes the four problems the first evaluation exposed in production's Tier 1:
//   1. Exact match is checked across ALL FAQs first (production returns whichever FAQ comes first in DB order).
//   2. Keywords no longer answer instantly. They only give a boost in Tier 2.
//   3. Keywords match WHOLE WORDS ("day" no longer matches "today", "place" no longer matches "replace").
//   4. A keyword shared by more than one FAQ ("return", "products", "when"...) is ignored, because it cannot tell FAQs apart.
// Also: word-overlap ignores stop-words, and an optional margin rule rejects near-ties between different answers.
const STOP = new Set(("the and for you your are was were what when where who whom how why does did can could would should will " +
  "have has had with this that these those from about any some there their them they our out not but all get got " +
  "day days open place time much many ").split(" "));
const hasWord = (q, kw) => (" " + q + " ").includes(" " + kw + " ");
function prepareFixed(db) {
  const df = new Map();
  for (const f of db) for (const k of new Set(f.keywords)) df.set(k, (df.get(k) || 0) + 1);
  for (const f of db) f.goodKeywords = f.keywords.filter((k) => df.get(k) === 1 && !STOP.has(k));
}
function overlapFixed(q1, q2) {
  const c = (t) => t.split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  const w2 = c(q2);
  return c(q1).some((w) => w2.includes(w));
}
function tier1Fixed(db, q) {
  const exact = db.find((f) => f.normQ && f.normQ === q);
  if (exact) return { faq: exact, how: "exact_faq_match" };
  // user's message contains a whole FAQ question: take the longest one
  const contains = db.filter((f) => f.normQ.length >= 4 && q.includes(f.normQ)).sort((a, b) => b.normQ.length - a.normQ.length);
  if (contains.length) return { faq: contains[0], how: "substring_faq_match" };
  // user's message is a fragment of a FAQ question: only accept if it identifies exactly ONE FAQ
  if (q.length >= 4) {
    const frag = db.filter((f) => f.normQ.includes(q));
    if (frag.length === 1) return { faq: frag[0], how: "unique_fragment_match" };
  }
  return null;
}
function tier2Fixed(db, q, qVec) {
  return db
    .map((f) => {
      const cos = simCos(qVec, f);
      let score = cos;
      if (overlapFixed(q, f.normQ)) score += 0.08;
      if (f.goodKeywords.find((kw) => hasWord(q, kw))) score += 0.15;
      return { faq: f, cos, score };
    })
    .sort((a, b) => b.score - a.score);
}
function marginOk(ranked) {
  if (!FIX || !MARGIN) return true;
  const top = ranked[0];
  const rival = ranked.find((r) => r.faq.answer !== top.faq.answer);
  return !rival || top.score - rival.score >= MARGIN;
}

// ------------------------------------------------------------------ load FAQs
function loadFaqsFromExport(p) {
  const raw = fs.readFileSync(p, "utf8").trim();
  let arr;
  try { arr = JSON.parse(raw); if (!Array.isArray(arr)) arr = [arr]; }
  catch { arr = raw.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } // mongoexport = one JSON per line
  return arr.map((d) => ({
    id: String(d._id && d._id.$oid ? d._id.$oid : d._id),
    question: d.primaryQuestion || d.question || "",
    answer: d.primaryResponse || d.answer || "",
    keywords: (d.keywords || []).map((k) => normalize(k)).filter(Boolean),
  }));
}
function loadFaqsFromCsv(rows) {
  const seen = new Map();
  for (const r of rows) {
    if (r.query_type === "exact" && r.expected_faq_id && !seen.has(r.expected_faq_id))
      seen.set(r.expected_faq_id, { id: r.expected_faq_id, question: r.query, answer: r.expected_answer, keywords: [] });
  }
  return [...seen.values()];
}

// ------------------------------------------------------------------ main
(async () => {
  const { header, data } = parseCSV(fs.readFileSync(CSV_PATH, "utf8"));
  console.log(`MODE: ${DRY ? "--dry (toy embeddings: threshold numbers are meaningless)" : "real all-MiniLM-L6-v2"}`);
  console.log(`CSV: ${data.length} test rows | thresholds: short(<=3 words)=${SHORT_T}, long=${LONG_T}`);

  let faqs;
  if (FAQ_PATH) { faqs = loadFaqsFromExport(FAQ_PATH); console.log(`FAQs: ${faqs.length} loaded from ${FAQ_PATH} (with real keywords)`); }
  else {
    faqs = loadFaqsFromCsv(data);
    console.log(`FAQs: ${faqs.length} rebuilt from the CSV's exact rows.`);
    console.log("  !! NO KEYWORDS in this mode: Tier-1 keyword matching and the +0.15 boost are NOT simulated.");
    console.log("  !! Export your faqs collection and pass --faqs for results that match production.");
  }
  const db = [];
  for (const f of faqs) {
    const normQ = normalize(f.question);
    const withAnswer = normQ + " " + normalize(f.answer || "");
    db.push({
      ...f, normQ,
      vec: await embed(EMBED_ANSWER && !MULTI ? withAnswer : normQ),
      vec2: MULTI ? await embed(withAnswer) : null,
    });
  }
  if (FIX) prepareFixed(db);
  const T1 = FIX ? tier1Fixed : tier1, T2 = FIX ? tier2Fixed : tier2;
  if (MULTI) console.log("INDEX: two vectors per FAQ (question, question+answer), best of the two (--multi-vector)");
  else if (EMBED_ANSWER) console.log("INDEX: question + answer text (--embed-answer)");
  console.log(FIX ? `PIPELINE: FIXED (exact-first, whole-word keywords as boost only, ambiguous keywords ignored, margin=${MARGIN})` : "PIPELINE: CURRENT production logic");
  await embed("warm up"); // so model load time is not counted as latency

  const results = [];
  for (const r of data) {
    const accepted = new Set((r.accepted_faq_ids || r.expected_faq_id || "").split(";").map((s) => s.trim()).filter(Boolean));
    const answerable = String(r.expected_answerable).toLowerCase() === "true";
    const q = normalize(r.query);
    const words = q ? q.split(/\s+/).length : 0;
    const T = words <= 3 ? SHORT_T : LONG_T;
    const res = { row: r, accepted, answerable, words, T, answered: false, faq: null, source: "fallback", latency: 0, ranked: null, tier1: null, lowSignal: false };

    const t0 = performance.now();
    if (isLowSignalMessage(r.query)) {
      res.lowSignal = true; res.answered = true; res.source = "low_signal_fastpath";
    } else {
      const t1 = T1(db, q);
      if (t1) { res.answered = true; res.faq = t1.faq; res.source = t1.how; res.tier1 = t1; }
      else {
        const qVec = await embed(q);
        res.ranked = T2(db, q, qVec);
        const top = res.ranked[0];
        if (top && top.score >= T && marginOk(res.ranked)) { res.answered = true; res.faq = top.faq; res.source = `semantic_faq_match(${top.score.toFixed(2)})`; }
      }
    }
    res.latency = Math.round(performance.now() - t0);

    // correctness
    if (res.lowSignal) res.correct = r.category === "greeting";
    else if (answerable) res.correct = res.answered && accepted.has(res.faq.id);
    else res.correct = !res.answered;
    results.push(res);

    if (VERBOSE && res.ranked) {
      console.log(`Q "${r.query}" [${answerable ? "expect FAQ" : "expect FALLBACK"}] -> ${res.source}`);
      res.ranked.slice(0, 3).forEach((x) => console.log(`    ${x.score.toFixed(3)} (cos ${x.cos.toFixed(3)}) ${x.faq.question}`));
    }
  }

  // ---------------------------------------------------------------- summary
  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "n/a");
  const total = results.length, ok = results.filter((x) => x.correct).length;
  console.log(`\n=== OVERALL (at current thresholds) ===\nCorrect behaviour: ${ok}/${total} = ${pct(ok, total)}`);

  const grp = (key) => {
    const m = {};
    for (const x of results) { const k = x.row[key]; (m[k] ||= { n: 0, ok: 0 }); m[k].n++; if (x.correct) m[k].ok++; }
    return m;
  };
  console.log("\n--- by query_type ---");
  for (const [k, v] of Object.entries(grp("query_type"))) console.log(`${k.padEnd(24)} ${v.ok}/${v.n}  ${pct(v.ok, v.n)}`);

  const answerableRows = results.filter((x) => x.answerable && !x.lowSignal);
  const t1Rows = results.filter((x) => x.tier1);
  const t1Wrong = t1Rows.filter((x) => !x.correct);
  console.log("\n--- who answered? ---");
  console.log(`Low-signal fast path : ${results.filter((x) => x.lowSignal).length}`);
  console.log(`Tier 1 answered      : ${t1Rows.length}  (wrong: ${t1Wrong.length})`);
  console.log(`Tier 2 answered      : ${results.filter((x) => !x.tier1 && !x.lowSignal && x.answered).length}`);
  console.log(`Fell to fallback     : ${results.filter((x) => !x.answered).length}`);
  const wrongFaq = results.filter((x) => x.answerable && x.answered && !x.lowSignal && !x.correct).length;
  const falseAnswers = results.filter((x) => !x.answerable && x.answered).length;
  const missed = results.filter((x) => x.answerable && !x.answered).length;
  console.log(`\nWrong FAQ returned (worst)        : ${wrongFaq}`);
  console.log(`Answered an out-of-scope question : ${falseAnswers}`);
  console.log(`Missed (safe fallback)            : ${missed}  of ${answerableRows.length} answerable`);

  console.log("\n=== FAILURES (read every one) ===");
  for (const x of results.filter((x) => !x.correct)) {
    const got = x.answered ? (x.faq ? x.faq.question : "(greeting)") : "FALLBACK";
    const best = x.ranked ? ` best score ${x.ranked[0].score.toFixed(3)} vs T=${x.T}` : "";
    console.log(`- [${x.row.test_id}] "${x.row.query}"\n    expected: ${x.answerable ? (db.find((f) => x.accepted.has(f.id)) || {}).question || "?" : "FALLBACK"}\n    got     : ${got}  via ${x.source}${best}`);
  }

  // ---------------------------------------------------------------- threshold sweep (queries that reach Tier 2)
  const reach = results.filter((x) => !x.tier1 && !x.lowSignal && x.ranked);
  function sweep(label, subset) {
    console.log(`\n=== SWEEP: ${label} (${subset.length} queries that reached Tier 2) ===`);
    console.log("thr  | correct | wrong-FAQ | answered-OOS | missed | precision | coverage | F1");
    let best = null;
    for (let t = 0.3; t <= 0.8001; t += 0.05) {
      let c = 0, w = 0, o = 0, m = 0;
      for (const x of subset) {
        const top = x.ranked[0], ans = top.score >= t;
        if (!x.answerable) { if (ans) o++; }
        else if (!ans) m++;
        else if (x.accepted.has(top.faq.id)) c++;
        else w++;
      }
      const inScope = subset.filter((x) => x.answerable).length;
      const prec = c + w + o ? c / (c + w + o) : 1, cov = inScope ? c / inScope : 0;
      const f1 = prec + cov ? (2 * prec * cov) / (prec + cov) : 0;
      if (!best || f1 > best.f1 + 1e-9) best = { t, f1 };
      console.log(`${t.toFixed(2)} | ${String(c).padStart(7)} | ${String(w).padStart(9)} | ${String(o).padStart(12)} | ${String(m).padStart(6)} | ${prec.toFixed(2).padStart(9)} | ${cov.toFixed(2).padStart(8)} | ${f1.toFixed(2)}`);
    }
    console.log(`Best F1 around T=${best.t.toFixed(2)} (F1 ${best.f1.toFixed(2)})`);
  }
  sweep("SHORT (<=3 words)", reach.filter((x) => x.words <= 3));
  sweep("LONG (>3 words)", reach.filter((x) => x.words > 3));

  // ---------------------------------------------------------------- separation of raw cosine
  const pos = reach.filter((x) => x.answerable).map((x) => Math.max(...x.ranked.filter((r) => x.accepted.has(r.faq.id)).map((r) => r.cos)));
  const neg = reach.filter((x) => !x.answerable).map((x) => Math.max(...x.ranked.map((r) => r.cos)));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  if (pos.length && neg.length) {
    console.log("\n=== RAW COSINE SEPARATION (no boosts) ===");
    console.log(`correct FAQ : mean ${mean(pos).toFixed(3)}  min ${Math.min(...pos).toFixed(3)}`);
    console.log(`out-of-scope: mean ${mean(neg).toFixed(3)}  max ${Math.max(...neg).toFixed(3)}`);
    console.log("Clean gap exists only if out-of-scope MAX < correct-FAQ MIN.");
  }

  // ---------------------------------------------------------------- write filled CSV
  const lines = [header.map(csvCell).join(",")];
  for (const x of results) {
    const r = { ...x.row };
    r.actual_faq_id = x.faq ? x.faq.id : "";
    r.actual_answer = x.lowSignal ? "(greeting fast path)" : x.faq ? x.faq.answer : "";
    r.retrieval_source = x.source;
    r.latency_ms = x.latency;
    r.is_retrieval_correct = x.correct;
    r.is_answer_correct = x.correct;
    lines.push(header.map((h) => csvCell(r[h])).join(","));
  }
  fs.writeFileSync(OUT_PATH, lines.join("\n"), "utf8");
  console.log(`\nWrote filled results to ${OUT_PATH}`);
})();
