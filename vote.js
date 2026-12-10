import { ELECTION } from "./config.js";
import { db, normalizeIndex, normalizeCode, formatIndex, fs } from "./common.js";

const { doc, getDoc, writeBatch, serverTimestamp } = fs;
const $ = (id) => document.getElementById(id);

const form = $("voteForm");
const statusEl = $("status");
const errorEl = $("error");
const submitBtn = $("submitBtn");
const confirmDlg = $("confirm");

let electionOpen = false;
let pending = null;

// ---------- page setup ----------
document.title = ELECTION.title;
$("title").textContent = ELECTION.title;
$("subtitle").textContent = ELECTION.subtitle || "";
$("index").placeholder = ELECTION.indexPlaceholder || "";
$("indexHint").textContent = ELECTION.indexHint || "";
if (!ELECTION.requireCode) $("codeField").hidden = true;

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

const list = $("candidates");
ELECTION.candidates.forEach((c) => {
  const label = document.createElement("label");
  label.className = "candidate";

  const input = document.createElement("input");
  input.type = "radio";
  input.name = "candidate";
  input.value = c.id;

  const avatar = document.createElement("span");
  avatar.className = "avatar";
  if (c.photo) {
    const img = document.createElement("img");
    img.src = c.photo;
    img.alt = "";
    avatar.appendChild(img);
  } else {
    avatar.textContent = initials(c.name);
  }

  const info = document.createElement("span");
  info.className = "info";
  const strong = document.createElement("strong");
  strong.textContent = c.name;
  info.appendChild(strong);
  if (c.description) {
    const small = document.createElement("small");
    small.textContent = c.description;
    info.appendChild(small);
  }

  const tick = document.createElement("span");
  tick.className = "tick";
  tick.setAttribute("aria-hidden", "true");

  label.append(input, avatar, info, tick);
  list.appendChild(label);
});

// ---------- helpers ----------
function showStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = "banner " + kind;
  statusEl.hidden = false;
}
function showError(text) {
  errorEl.textContent = text;
  errorEl.hidden = false;
  errorEl.scrollIntoView({ behavior: "smooth", block: "center" });
}
function hideError() {
  errorEl.hidden = true;
}
function setFormEnabled(on) {
  form.querySelectorAll("input, button").forEach((el) => (el.disabled = !on));
}
function setBusy(on) {
  submitBtn.disabled = on;
  submitBtn.textContent = on ? "Submitting…" : "Review my vote";
}

// ---------- is voting open? ----------
async function loadStatus() {
  try {
    const snap = await getDoc(doc(db, "settings", "election"));
    electionOpen = snap.exists() && snap.data().open === true;
  } catch (err) {
    console.error(err);
    electionOpen = false;
    showStatus("Couldn't connect to the voting server. Check your internet and reload the page.", "closed");
    setFormEnabled(false);
    return;
  }
  if (electionOpen) {
    showStatus("Voting is open", "open");
    setFormEnabled(true);
  } else {
    showStatus("Voting is closed right now.", "closed");
    setFormEnabled(false);
  }
}
loadStatus();

// ---------- step 1: validate and ask for confirmation ----------
form.addEventListener("submit", (e) => {
  e.preventDefault();
  hideError();

  const typed = $("index").value.trim();
  const idx = normalizeIndex(typed);
  if (!idx) return showError("Please enter your index number.");
  if (ELECTION.indexPattern && !ELECTION.indexPattern.test(idx)) {
    return showError(`"${typed}" isn't a valid index number. ${ELECTION.indexHint || ""}`);
  }
  const raw = formatIndex(idx);

  const code = ELECTION.requireCode ? normalizeCode($("code").value) : "";
  if (ELECTION.requireCode && !code) return showError("Please enter your voting code.");

  const choice = form.querySelector('input[name="candidate"]:checked');
  if (!choice) return showError("Please choose a candidate.");
  const cand = ELECTION.candidates.find((c) => c.id === choice.value);

  pending = { idx, raw, code, cand };
  $("confirmName").textContent = cand.name;
  $("confirmIndex").textContent = raw;
  confirmDlg.showModal();
});

confirmDlg.addEventListener("close", () => {
  if (confirmDlg.returnValue === "ok" && pending) castVote(pending);
});

// ---------- step 2: write the vote ----------
async function castVote({ idx, raw, code, cand }) {
  setBusy(true);
  hideError();
  try {
    const votedRef = doc(db, "voted", idx);
    const already = await getDoc(votedRef);
    if (already.exists()) {
      showError("This index number has already voted. Each member can vote only once.");
      return;
    }

    // Both documents are written together. The database rules accept this
    // only if the index is on the list, the code matches and it hasn't voted yet.
    const batch = writeBatch(db);
    batch.set(doc(db, "votes", idx), { candidate: cand.id, code, ts: serverTimestamp() });
    batch.set(votedRef, { ts: serverTimestamp() });
    await batch.commit();

    form.hidden = true;
    statusEl.hidden = true;
    $("doneIndex").textContent = raw;
    $("doneTime").textContent = new Date().toLocaleString();
    $("done").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error(err);
    if (err.code === "permission-denied") {
      await loadStatus();
      if (!electionOpen) {
        showError("Voting is closed. Your vote was not recorded.");
      } else if (ELECTION.requireCode) {
        showError("Vote not accepted. Check your index number and voting code. If this index has already voted, it can't vote again.");
      } else {
        showError("Vote not accepted. This index number isn't on the voter list, or it has already voted.");
      }
    } else {
      showError("Connection problem. Your vote was NOT recorded. Check your internet and try again.");
    }
  } finally {
    setBusy(false);
    pending = null;
  }
}
