// Shared Firebase setup. The SDK version is also used in admin.js — keep them the same.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
export * as fs from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Turns any way of typing an index number into one database key.
// "2023/FM/123", "2023 / fm / 123", "2023-FM-0123"  →  "2023FM123"
// (Firestore document IDs cannot contain "/", so this is also required.)
export function normalizeIndex(raw) {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[\s\/\\\-_.#\[\]]+/g, "")
    .replace(/^(\d{4})FM0*(?=\d)/, "$1FM"); // 2023FM007 → 2023FM7
}

// Database key back to the normal written form: "2023FM123" → "2023/FM/123"
export function formatIndex(id) {
  return String(id).replace(/^(\d{4})FM(\d+)$/, "$1/FM/$2");
}

export function normalizeCode(raw) {
  return String(raw ?? "").toUpperCase().replace(/\s+/g, "");
}
