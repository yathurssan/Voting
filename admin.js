import { ELECTION } from "./config.js";
import { app, db, normalizeIndex, normalizeCode, formatIndex, fs } from "./common.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const {
  doc, getDoc, setDoc, getDocs, collection, writeBatch, serverTimestamp, getCountFromServer,
} = fs;

const auth = getAuth(app);
const $ = (id) => document.getElementById(id);
const BATCH_SIZE = 450; // Firestore allows max 500 writes per batch

$("title").textContent = ELECTION.title + " — admin";
if (!ELECTION.requireCode) {
  $("printSlipsBtn").hidden = true;
  $("downloadCodesBtn").textContent = "Download voter list (CSV)";
}

function msg(el, text, kind = "") {
  el.textContent = text;
  el.className = "msg " + kind;
}
function errText(err) {
  if (err?.code === "permission-denied") return "Permission denied. Check that your UID is in firestore.rules and the rules are published.";
  return err?.message || String(err);
}

// ---------- sign in ----------
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginError").hidden = true;
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
  } catch (err) {
    $("loginError").textContent = "Sign-in failed: " + (err.code || err.message);
    $("loginError").hidden = false;
  }
});
$("logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  $("loginCard").hidden = !!user;
  $("panel").hidden = !user;
  if (user) {
    $("who").textContent = user.email;
    $("uid").textContent = user.uid;
    refreshSettings();
    loadResults();
  }
});

// ---------- 1. voter list ----------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars, no I/O/0/1
function genCode(len = 8) {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => CODE_ALPHABET[x % 32]).join("");
}

function parseList(text) {
  const rows = [];
  const seen = new Set();
  const dups = [];
  const invalid = [];
  let first = true;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[,\t;]/).map((s) => s.trim().replace(/^"|"$/g, ""));
    if (first) {
      first = false;
      if (/index|reg|name/i.test(parts[0])) continue; // header row
    }
    const id = normalizeIndex(parts[0]);
    if (!id) continue;
    if (ELECTION.indexPattern && !ELECTION.indexPattern.test(id)) { invalid.push(parts[0]); continue; }
    if (seen.has(id)) { dups.push(parts[0]); continue; }
    seen.add(id);
    rows.push({ label: formatIndex(id), id, code: normalizeCode(parts[1] || "") });
  }
  return { rows, dups, invalid };
}

function describeParse() {
  const { rows, dups, invalid } = parseList($("voterList").value);
  let s = rows.length ? `${rows.length} unique index numbers found.` : "";
  if (invalid.length) s += ` ${invalid.length} line(s) are not in the right format and will be skipped: ${invalid.slice(0, 5).join(", ")}${invalid.length > 5 ? "…" : ""}`;
  if (dups.length) s += ` ${dups.length} duplicate line(s) will be ignored: ${dups.slice(0, 5).join(", ")}${dups.length > 5 ? "…" : ""}`;
  $("parseInfo").textContent = s;
}
$("voterList").addEventListener("input", describeParse);

$("uploadBtn").addEventListener("click", async () => {
  const out = $("voterMsg");
  const { rows } = parseList($("voterList").value);
  if (!rows.length) return msg(out, "Paste the index numbers first.", "bad");

  try {
    msg(out, "Checking which index numbers are already uploaded…");
    const existing = new Set();
    (await getDocs(collection(db, "voters"))).forEach((d) => existing.add(d.id));
    const overwrite = $("overwrite").checked;

    const toWrite = rows
      .filter((r) => overwrite || !existing.has(r.id))
      .map((r) => ({ ...r, code: ELECTION.requireCode ? (r.code || genCode()) : "" }));

    const skipped = rows.length - toWrite.length;
    if (!toWrite.length) return msg(out, `Nothing to upload. All ${rows.length} are already on the list.`, "ok");

    const replacing = toWrite.filter((r) => existing.has(r.id)).length;
    if (replacing && !confirm(`This replaces the codes of ${replacing} index numbers already uploaded. Codes you have sent them will stop working. Continue?`)) {
      return msg(out, "Cancelled.");
    }

    for (let i = 0; i < toWrite.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      toWrite.slice(i, i + BATCH_SIZE).forEach((r) =>
        batch.set(doc(db, "voters", r.id), { code: r.code, label: r.label })
      );
      await batch.commit();
      msg(out, `Uploading… ${Math.min(i + BATCH_SIZE, toWrite.length)} / ${toWrite.length}`);
    }
    msg(out, `Done. Uploaded ${toWrite.length}${skipped ? `, skipped ${skipped} already on the list` : ""}. Now download the codes CSV.`, "ok");
    loadResults();
  } catch (err) {
    console.error(err);
    msg(out, "Upload failed: " + errText(err), "bad");
  }
});

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function downloadCSV(filename, rows) {
  const text = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

$("downloadCodesBtn").addEventListener("click", async () => {
  const out = $("voterMsg");
  try {
    msg(out, "Loading voter list…");
    const snap = await getDocs(collection(db, "voters"));
    const body = snap.docs
      .map((d) => [d.data().label || d.id, d.data().code || ""])
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    downloadCSV("voter-codes.csv", [["index_number", "voting_code"], ...body]);
    msg(out, `Downloaded ${body.length} voters. Keep this file private.`, "ok");
  } catch (err) {
    msg(out, "Download failed: " + errText(err), "bad");
  }
});

// Printable slips: 10 per A4 page, cut along the dashed lines.
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

$("printSlipsBtn").addEventListener("click", async () => {
  const out = $("voterMsg");
  const win = window.open("", "_blank"); // open first, so pop-up blockers allow it
  if (!win) return msg(out, "Your browser blocked the new tab. Allow pop-ups for this site and try again.", "bad");
  try {
    win.document.write("<p style='font-family:sans-serif'>Loading voter codes…</p>");
    const snap = await getDocs(collection(db, "voters"));
    const voters = snap.docs
      .map((d) => ({ label: d.data().label || d.id, code: d.data().code || "" }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    if (!voters.length) { win.close(); return msg(out, "Upload the voter list first.", "bad"); }

    const siteUrl = location.href.replace(/admin\.html.*$/, "");
    const slips = voters.map((v) => `
      <div class="slip">
        <div class="t">${escapeHtml(ELECTION.title)}</div>
        <div class="k">Index number</div><div class="v">${escapeHtml(v.label)}</div>
        <div class="k">Your voting code</div><div class="v code">${escapeHtml(v.code || "(not needed)")}</div>
        <div class="u">Vote at: ${escapeHtml(siteUrl)}</div>
        <div class="n">Keep this code private. It can be used only once.</div>
      </div>`).join("");

    win.document.open();
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Voting code slips</title>
      <style>
        @page { size: A4; margin: 10mm; }
        body { margin: 0; font-family: system-ui, sans-serif; color: #111; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; }
        .slip { height: 50mm; padding: 5mm 6mm; box-sizing: border-box; border: 1px dashed #999; break-inside: avoid; overflow: hidden; }
        .t { font-weight: 700; font-size: 11pt; margin-bottom: 2mm; }
        .k { font-size: 8pt; color: #555; text-transform: uppercase; letter-spacing: .05em; }
        .v { font-size: 13pt; font-weight: 600; margin-bottom: 1.5mm; }
        .code { font-family: ui-monospace, Consolas, monospace; font-size: 16pt; letter-spacing: .12em; }
        .u { font-size: 8pt; word-break: break-all; }
        .n { font-size: 7.5pt; color: #555; margin-top: 1mm; }
        .bar { padding: 10px; font-family: sans-serif; }
        @media print { .bar { display: none; } }
      </style></head><body>
      <div class="bar">${voters.length} slips. <button onclick="print()">Print</button></div>
      <div class="grid">${slips}</div></body></html>`);
    win.document.close();
    msg(out, `Opened ${voters.length} slips in a new tab.`, "ok");
  } catch (err) {
    win.close();
    msg(out, "Couldn't load codes: " + errText(err), "bad");
  }
});

// ---------- 2. open / close ----------
const configIds = ELECTION.candidates.map((c) => c.id);

async function refreshSettings() {
  try {
    const s = await getDoc(doc(db, "settings", "election"));
    const d = s.exists() ? s.data() : null;
    $("openState").textContent = d?.open ? "OPEN" : "CLOSED";
    $("openState").className = d?.open ? "good" : "badc";
    const saved = d?.candidates || [];
    const mismatch = d && JSON.stringify(saved) !== JSON.stringify(configIds);
    $("candWarn").hidden = !mismatch;
    if (mismatch) $("candWarn").textContent = `Saved candidates (${saved.join(", ")}) differ from config.js (${configIds.join(", ")}). Press "Open voting" to save the config.js list.`;
  } catch (err) {
    msg($("settingsMsg"), errText(err), "bad");
  }
}

async function setOpen(open) {
  try {
    await setDoc(doc(db, "settings", "election"), {
      open, candidates: configIds, updatedAt: serverTimestamp(),
    });
    msg($("settingsMsg"), open ? "Voting is now OPEN." : "Voting is now CLOSED.", "ok");
    refreshSettings();
  } catch (err) {
    msg($("settingsMsg"), errText(err), "bad");
  }
}
$("openBtn").addEventListener("click", () => setOpen(true));
$("closeBtn").addEventListener("click", () => setOpen(false));

// ---------- 3. results ----------
let lastResults = null;

async function loadResults() {
  const box = $("results");
  try {
    const [votesSnap, countSnap] = await Promise.all([
      getDocs(collection(db, "votes")),
      getCountFromServer(collection(db, "voters")),
    ]);
    const totalVoters = countSnap.data().count;
    const tally = new Map(ELECTION.candidates.map((c) => [c.id, 0]));
    let other = 0;
    votesSnap.forEach((d) => {
      const c = d.data().candidate;
      if (tally.has(c)) tally.set(c, tally.get(c) + 1); else other++;
    });
    const cast = votesSnap.size;
    const pct = (n, of) => (of ? ((n / of) * 100).toFixed(1) : "0.0");

    $("turnout").textContent = `${cast} of ${totalVoters} members have voted (${pct(cast, totalVoters)}% turnout).`;

    const rows = ELECTION.candidates
      .map((c) => ({ name: c.name, n: tally.get(c.id) }))
      .sort((a, b) => b.n - a.n);
    if (other) rows.push({ name: "Unknown candidate id", n: other });

    box.replaceChildren();
    rows.forEach((r, i) => {
      const row = document.createElement("div");
      row.className = "result" + (i === 0 && r.n > 0 ? " lead" : "");
      const head = document.createElement("div");
      head.className = "result-head";
      const name = document.createElement("span");
      name.textContent = r.name;
      const num = document.createElement("span");
      num.textContent = `${r.n} (${pct(r.n, cast)}%)`;
      head.append(name, num);
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("span");
      fill.style.width = pct(r.n, cast) + "%";
      bar.appendChild(fill);
      row.append(head, bar);
      box.appendChild(row);
    });

    lastResults = { rows, cast, totalVoters };
    $("exportResultsBtn").hidden = false;
  } catch (err) {
    box.textContent = errText(err);
  }
}
$("resultsBtn").addEventListener("click", loadResults);

$("exportResultsBtn").addEventListener("click", () => {
  if (!lastResults) return;
  const { rows, cast, totalVoters } = lastResults;
  downloadCSV("results.csv", [
    ["candidate", "votes", "percent_of_votes"],
    ...rows.map((r) => [r.name, r.n, cast ? ((r.n / cast) * 100).toFixed(2) : "0"]),
    [],
    ["total_votes", cast],
    ["registered_voters", totalVoters],
    ["generated", new Date().toISOString()],
  ]);
});

// ---------- 4. reset ----------
async function deleteAll(name) {
  const snap = await getDocs(collection(db, name));
  const ids = snap.docs.map((d) => d.ref);
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    ids.slice(i, i + BATCH_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
  return ids.length;
}

$("resetBtn").addEventListener("click", async () => {
  const out = $("resetMsg");
  if ($("resetConfirm").value.trim() !== "RESET") return msg(out, 'Type RESET in the box first.', "bad");
  try {
    msg(out, "Deleting…");
    const v = await deleteAll("votes");
    await deleteAll("voted");
    $("resetConfirm").value = "";
    msg(out, `Deleted ${v} votes.`, "ok");
    loadResults();
  } catch (err) {
    msg(out, "Reset failed: " + errText(err), "bad");
  }
});
