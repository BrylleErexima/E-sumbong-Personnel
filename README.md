# E-Sumbong Personnel

The personnel web app now uses the mobile app's existing Firebase Firestore complaint collection: project `baryolink-9d2ed`, database `(default)`, path `users/{residentUid}/complaints/{complaintId}`. The personnel server also reads legacy root-level `complaints` through an authorized collection-group query. Mobile submissions are read directly; they are not copied into a separate complaint database. Personnel logins and sessions remain in the personnel database. Existing local API complaint records remain visible alongside mobile submissions.

The purple PDF layout is preserved across login, registration, dashboard, complaint management, monthly reports, notifications, profile, and logout confirmation. Complaint details also show resident/contact details, incident date/time/location, map coordinates, category answers, and evidence metadata from the latest mobile schema.

## Run locally

Requires Node.js 24 or newer. Install the PDF export dependency once with `npm.cmd ci`.

```powershell
cd C:\Users\63907\Downloads\Personnel\personnel-app
npm.cmd ci
node scripts/build.mjs
node server.mjs
```

Open http://localhost:5173 and log in with your personnel account. Every personnel account can sign in immediately after registration. Existing pending accounts are activated after a successful password check; no officer approval is required. The mobile connection is enabled by default in the local server. The hosted version uses the FIRESTORE_PROJECT environment variable. Mobile users continue using Firebase directly and do not need access to the private personnel website.

Complaints refresh every 10 seconds while the page is visible and no case dialog is open. Refresh is also available in Complaints. The connection banner shows the last successful refresh and any sync error. Status changes, assignment, priority, and case notes/history write to the same owner-scoped Firestore document. The mobile app supports For Verification, Under Review, and Resolved; the personnel editor uses those statuses for mobile cases. Submitted/In Progress remain available for legacy local cases and reporting. Mobile resident/incident/answer/evidence fields are preserved using an update mask. Concurrent edits return a conflict instead of overwriting another change.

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

FIRESTORE_PROJECT selects the shared Firebase project. FIRESTORE_DATABASE defaults to `(default)` and FIRESTORE_COLLECTION defaults to `complaints`. The Worker accepts FIREBASE_SERVICE_ACCOUNT_JSON (hosted secret) or, locally, FIREBASE_SERVICE_ACCOUNT_FILE (default data/firebase-service-account.json). Short-lived FIRESTORE_ACCESS_TOKEN is also supported for controlled tests. OAuth tokens refresh automatically from the service-account key. Do not put tokens into browser JavaScript or Git.

The mobile app now uses Firebase Authentication and owner-scoped Firestore rules. The personnel server uses a dedicated Google service account with the project role roles/datastore.user. Firebase rules were preserved. Server credentials are stored locally in ignored data/firebase-service-account.json and in a hosted Site secret, never in source or browser JavaScript. Local personnel sessions/accounts remain separate from Firebase resident identities; complaint records are shared, not copied.

The upstream app stores evidence as phone-local paths. Captions/type metadata appear in personnel details, but those files cannot be opened on another device until the mobile app uploads them to shared storage. HTTPS evidence URLs, when provided, can be opened. Email/SMS recovery and delivery remain unconfigured. Monthly PDF export downloads a PDF file directly with the selected period, status totals, category totals, weekly submissions, and resolution rate. It does not open the print dialog. PDF generation runs locally in the browser and excludes resident details.

Visual browser checks were unavailable because the computer/browser control service was disconnected. Build, syntax, API, live read-only connection, and Flutter tests were run.

## Current mobile compatibility

See [the compatibility notes](docs/mobile-compatibility.md) for the audited mobile schema and account behavior. The earlier resident-connected folder and integration adapters target an older mobile revision; do not use them to replace the latest mobile Firebase authentication/service. The current mobile repository is authoritative.
