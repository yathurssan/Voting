# Members' Voting Website (GitHub Pages + Firebase)

A voting site for a fixed list of members (e.g. 187). Each index number can vote **once**.
The page is hosted free on GitHub Pages. Votes are stored in Firebase Firestore (free Spark plan).
Duplicate votes are blocked by **database security rules**, so editing the page in a browser can't get around them.

## Why Firebase is needed
GitHub Pages only serves static files. It can't store votes or check who has voted.
Without a database, every visitor's browser has its own separate copy of the page, so duplicate checking is impossible.
Firebase fills that gap at no cost for this size.

## How duplicates are prevented
* Each member has one document: `voters/{INDEX}`, holding their private code.
* A vote is saved as `votes/{INDEX}`. Because the document ID **is** the index number, there can only ever be one.
* The rules allow **create only**. No updates and no deletes (except the admin reset).
* A vote is accepted only if the index is on the list, the code matches, voting is open and the candidate is valid.
* `voted/{INDEX}` is a public marker with no candidate in it, so the page can say "already voted" while ballots stay secret.

Index numbers must use the format **year/FM/number**, e.g. `2023/FM/123`. The year and number can be anything.
Members can type `2023/FM/123`, `2023 / fm / 123` or `2023/FM/0123`, and all of them count as the same index.
Anything in another format is rejected with a message showing the correct format.
The site is currently set to **index number only** (`requireCode: false`), so no codes need to be handed out.

## Setup (about 20 minutes)

1. **Create a Firebase project.** Go to <https://console.firebase.google.com>, click Add project, and stay on the free Spark plan.
2. **Add a Web app.** Go to Project settings → Your apps → `</>`. Copy the `firebaseConfig` into `config.js`.
3. **Create Firestore.** Go to Build → Firestore Database → Create database → *production mode*. Region `asia-south1` (Mumbai) is closest to Sri Lanka.
4. **Create the admin login.** Go to Build → Authentication → Get started → enable *Email/Password*. Under Users → Add user, enter your email and a strong password.
   Optional: in Authentication → Settings → User actions, turn off "Enable create (sign-up)".
5. **Publish the rules.** Copy the user's **UID** from Authentication → Users. Open `firestore.rules`, replace `PASTE_YOUR_ADMIN_UID`, then paste the whole file into Firestore → Rules → **Publish**.
6. **Allow your GitHub domain.** In Authentication → Settings → Authorized domains, add `YOUR-USERNAME.github.io`.
7. **Edit `config.js`.** Set the title, the candidates and `requireCode`. Optionally add an `indexPattern`.
8. **Put it on GitHub.** Create a repo, upload all the files (they all go in the main folder, no subfolders), then go to Settings → Pages → Deploy from branch → `main` / root.
   Your site: `https://YOUR-USERNAME.github.io/REPO/`. Admin: `.../admin.html`.

## Running the election
1. Open `admin.html` and sign in.
2. Paste all 187 index numbers, one per line (copy a column from Excel). Click **Upload voter list**.
3. *(Only if you switch on codes with `requireCode: true`.)* Give each member their own code privately. Pick whichever is easiest:
   * **Print code slips** (admin page): prints 10 slips per A4 page with the index number, code and site link. Cut them up and hand each member their slip, or put it in a sealed envelope.
   * **Download voter codes (CSV)**: open it in Excel/Google Sheets and send each code by personal WhatsApp message or email.
   Never post the full list in a group chat.
4. **Test first.** Upload 2–3 fake index numbers, open voting, and vote. Try voting twice, then use a wrong code. Use **Reset all votes** afterwards, then delete the fake voters in the Firestore console.
5. Click **Open voting**. When the voting period ends, click **Close voting**.
6. Check **Results**. Turnout and counts update when you press Refresh.

## Index-number-only mode
Set `requireCode: false` in `config.js` **before** uploading the list. Every voter's code is then stored as empty.
⚠️ Then anyone who knows a classmate's index number can vote as them. Use this only if that risk is acceptable.

## Free-tier usage (well within limits)
About 4 reads and 2 writes per vote. For 187 voters that's about 750 reads and 375 writes. Spark allows 50,000 reads and 20,000 writes **per day**.
Each Results refresh reads every vote (at most 187 reads), so you can refresh as often as you like.

## Notes
* The Firebase `apiKey` in `config.js` is meant to be public. Security comes from `firestore.rules`.
* Who voted for whom is visible only to the admin (in the Firestore console). The public page and the `voted` markers never show a choice.
* For extra protection against bots, you can enable Firebase **App Check** with reCAPTCHA.
