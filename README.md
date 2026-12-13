# Team setup: personnel app

This is a separate Git repository. Commit package.json and package-lock.json together. Requires Node.js 24 or newer, including its built-in SQLite support.

From this repository in CMD:

```cmd
copy .env.example .env
npm.cmd ci
npm.cmd run dev
```

Copy the environment template only on first setup. Set FIRESTORE_INTEGRATION_PASSWORD to the shared integration account's password, obtained privately from your project maintainer. If this repository is not inside the resident repository, set MOBILE_REPOSITORY_PATH to the resident checkout so the server can read its Firebase configuration, or set FIREBASE_API_KEY and FIREBASE_STORAGE_BUCKET directly. Use the same FIRESTORE_PROJECT as the resident app. The dedicated integration account and published resident firestore.rules and storage.rules are required for shared data.

npm run dev and npm start now build the current source automatically before starting, preventing stale worker code or a missing dist folder on fresh clones. Open http://localhost:5173. Register a local personnel account; all existing and new personnel accounts can review resident verification requests. No reviewer ID allowlist is needed.

The default host is 127.0.0.1 for the staff laptop. Residents use Firebase directly and do not need to connect to this server. Set HOST=0.0.0.0 only if another staff device needs to access this portal on your local network.

Never commit .env, data/, node_modules/ or dist/. The local SQLite database contains accounts and resident-related data. A fresh clone does not contain your local personnel accounts. Push this repository separately from the resident app.

---

# E-Sumbong Personnel

The personnel web app now uses the mobile app's existing Firebase Firestore complaint collection: project `baryolink-9d2ed`, database `(default)`, path `users/{residentUid}/complaints/{complaintId}`. The personnel server also reads legacy root-level `complaints` through an authorized collection-group query. Mobile submissions are read directly; they are not copied into a separate complaint database. Personnel logins and sessions remain in the personnel database. Existing local API complaint records remain visible alongside mobile submissions.

Resident messages and follow-up requests are written directly to the owner's complaint document in Firestore. The personnel app combines them with staff replies and request decisions; the mobile app listens to the same document for live updates. Residents do not need the personnel API configured or reachable to use messaging or requests.

The purple PDF layout is preserved across login, registration, dashboard, complaint management, monthly reports, notifications, profile, and logout confirmation. Complaint details also show resident/contact details, incident date/time/location, map coordinates, category answers, and evidence metadata from the latest mobile schema.

## Run locally

Requires Node.js 24 or newer. Personnel accounts and sessions continue using local
SQLite. To read resident complaints from Firestore without Google Cloud CLI or a
service-account key:

1. In Firebase Console → Authentication → Users, add an Email/Password user with
   email `esumbong-firestore@personnel.e-sumbong.invalid` and a strong password.
2. Copy `.env.example` to `.env` and set `FIRESTORE_INTEGRATION_PASSWORD` to that
   password. The Firebase API key is read from the resident app's
   `android/app/google-services.json`; set `FIREBASE_API_KEY` only if the key is
   restricted or unavailable. Never commit `.env`.
3. In Firebase Console → Firestore Database → Rules, publish the workspace's
   `firestore.rules` so that this integration user can access resident complaint
   records. Restart the personnel server.

Publish the workspace's `firestore.rules` in Firebase Console → Firestore Database
→ Rules. The rules grant database administrator access only to this dedicated
integration account (and accounts already using the Firebase `admin` claim).

Install dependencies and start the app:

```powershell
cd E-sumbong-Personnel
Copy-Item .env.example .env
npm.cmd ci
node scripts/build.mjs
npm.cmd run dev
```

Open http://localhost:5173 and log in with your local personnel account. The server
prints which Firestore connection it is using. Without a configured Firestore
credential it remains in local-only complaint mode. `.env` and `data/` are ignored
by Git; never commit credentials or tokens.

The template binds to `127.0.0.1`. The resident app uses Firebase directly. To open the staff portal from another trusted local device, explicitly set `HOST=0.0.0.0`.

Every personnel account can sign in immediately after registration. Existing
pending accounts are activated after a successful password check; no officer
approval is required. Mobile users continue using Firebase directly and do not need
access to the private personnel website.

Complaints refresh every 10 seconds while the page is visible. An open case also refreshes its conversation and requests unless a staff member is editing a field. Refresh is available in Complaints. The connection banner shows the last successful refresh and any sync error. Status changes, assignment, priority, history, and staff replies write to the same owner-scoped Firestore document. The mobile app supports For Verification, Under Review, and Resolved; the personnel editor uses those statuses for mobile cases. Submitted/In Progress remain available for legacy local cases and reporting. Mobile resident/incident/answer/evidence fields are preserved using an update mask. Concurrent edits return a conflict instead of overwriting another change.

Staff can add next-step checklist items to a case and reopen completed items.
Residents see the checklist in mobile complaint details and can mark items
complete. These items are stored in the existing complaint record (`personnel`
metadata in Firestore or the local complaint record), alongside case history,
staff messages, and staff request decisions. Resident messages and requests use
the top-level `residentMessages` and `residentRequests` arrays so they can be
written with the resident's own Firebase session. Publish the workspace rules
to allow append-only resident messages and requests.

## Mobile app

Use the current [mobile repository](https://github.com/andredalman14-art/E-sumbong_MAD), which authenticates residents with Firebase and stores complaints under their own user IDs. Keep its Firebase login and complaint service. The old `resident-connected` copy and `integration/` adapters are historical references and should not replace the current mobile service. See [mobile compatibility](docs/mobile-compatibility.md).

## Verify

```powershell
node scripts/build.mjs
node --test tests/*.test.mjs
node scripts/validate-artifact.mjs
node scripts/check-mobile-connection.mjs
```

The first three commands are offline checks. Tests use synthetic data and an isolated in-memory database, covering the original workflow plus mobile field mapping, update masks, preservation of resident details, pagination, permission failures, and concurrent-edit conflicts. The connection check is read-only: it verifies live mobile records through the personnel API and prints counts only. No resident data is inserted, changed, or deleted by it.

Mobile checks:

```powershell
cd ..\resident-connected
flutter.bat test --no-pub
flutter.bat analyze --no-pub --no-fatal-infos
```

## Configuration and limits

FIRESTORE_PROJECT selects the shared Firebase project. FIRESTORE_DATABASE defaults to `(default)` and FIRESTORE_COLLECTION defaults to `complaints`. The server signs in with the Firebase Auth integration account and refreshes its short-lived token in memory. Never put its password or access tokens in browser JavaScript or Git.

The mobile app uses Firebase Authentication and owner-scoped Firestore rules. Resident messages and follow-up requests are direct Firestore writes; they do not pass through the personnel API. Personnel portal login remains local; the server uses the dedicated Firebase integration identity for Firestore reads and staff updates. No server credential is sent to browser code.

For a local showcase, the personnel web app server still needs to reach Firestore and Firebase Storage using its integration account. The mobile app reads its own complaint updates and writes resident messages, follow-up requests, and checklist completion directly to Firestore. It does not need the personnel API URL or a connection to the personnel server. Evidence uploaded by the mobile app to shared Storage can be opened by authorized personnel; older phone-local paths remain metadata-only. Email/SMS delivery remain unconfigured. Monthly PDF export downloads a PDF directly.

Visual browser checks were unavailable because the computer/browser control service was disconnected. Build, syntax, API, live read-only connection, and Flutter tests were run.

## Current mobile compatibility

See [the compatibility notes](docs/mobile-compatibility.md) for the audited mobile schema and account behavior. The earlier resident-connected folder and integration adapters target an older mobile revision; do not use them to replace the latest mobile Firebase authentication/service. The current mobile repository is authoritative.
