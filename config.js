// =====================================================================
//  EDIT THIS FILE — it is the only file you normally need to change.
// =====================================================================

// 1) Paste your Firebase web-app config here
//    (Firebase console → Project settings → Your apps → Web app → Config)
export const firebaseConfig = {
  apiKey: "PASTE_API_KEY",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000",
};

// 2) Election details
export const ELECTION = {
  title: "Members' Election 2026",
  subtitle: "One member, one vote. Your vote is final once submitted.",

  // false = index number only (current setting).
  // true  = members also need a private voting code (printed slips).
  requireCode: false,

  // Example shown inside the index box
  indexPlaceholder: "e.g. 2023/FM/123",
  indexHint: "Format: year/FM/number, for example 2023/FM/123",

  // Format check, applied AFTER normalising.
  // Normalising = uppercase, remove spaces and / - _ . and drop leading zeros of the number.
  // So "2023/FM/123", "2023 / fm / 123", "2023FM123" and "2023/FM/0123" all become "2023FM123".
  // This pattern means: any 4-digit year starting 19 or 20, then FM, then a 1-4 digit number.
  indexPattern: /^(19|20)\d{2}FM\d{1,4}$/,

  // Candidates — the "id" must be short and must never change once voting opens.
  candidates: [
    { id: "c1", name: "Candidate 1", description: "Short line about candidate 1", photo: "" },
    { id: "c2", name: "Candidate 2", description: "Short line about candidate 2", photo: "" },
  ],
};
