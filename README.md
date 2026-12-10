# E-Sumbong Personnel

The personnel web app now uses the mobile app's existing Firebase Firestore complaint collection: project `baryolink-9d2ed`, database `(default)`, collection `complaints`. Mobile submissions are read directly; they are not copied into a separate complaint database. Personnel logins and sessions remain in the personnel database. Existing local API complaint records remain visible alongside mobile submissions.

The purple PDF layout is preserved across login, registration, dashboard, complaint management, monthly reports, notifications, profile, and logout confirmation. Complaint details also show resident/contact details, incident date/time/location, map coordinates, category answers, and evidence metadata from the latest mobile schema.

## Run locally

Requires Node.js 24 or newer. Install the PDF export dependency once with `npm.cmd ci`.

```powershell
cd C:\Users\63907\Downloads\Personnel\personnel-app
npm.cmd ci
node scripts/build.mjs
node server.mjs
```

Open http://localhost:5173 and log in with your personnel account. The first account initializes the personnel installation; later accounts require approval. The mobile connection is enabled by default in the local server. The hosted version uses the FIRESTORE_PROJECT environment variable. Mobile users continue using Firebase directly and do not need access to the private personnel website.

Complaints refresh every 10 seconds while the page is visible and no case dialog is open. Refresh is also available in Complaints. The connection banner shows the last successful refresh and any sync error. Status changes, assignment, priority, notes/history, and replies write to the same Firestore document. Mobile resident/incident/answer/evidence fields are preserved using an update mask. Concurrent edits return a conflict instead of overwriting another change.

## Updated mobile copy

`../resident-connected` contains the latest GitHub mobile source (181a456) plus integration improvements. `../resident-reference`, including its local edits, was left untouched. No changes were pushed to the user's GitHub repository.

The connected copy:

- Replaces seeded demonstration complaints with Firestore snapshots.
- Receives updates to existing cases instead of ignoring already-loaded IDs.
- Displays Submitted and In Progress in addition to the existing statuses.
- Uses unique Firebase-based references, preventing devices from overwriting the same sequential complaint ID.
- Shows success only after Firebase confirms the save; failures are reported as failures.
- Preserves the selected incident date instead of replacing formatted dates with today's date.

To run that copy on Android:

```powershell
cd C:\Users\63907\Downloads\Personnel\resident-connected
flutter.bat pub get
flutter.bat run
```

The latest upstream app can already submit to the shared collection; reinstall the connected copy for the live mobile status and unique-ID improvements. A mobile build based on the older mock-only checkout must be replaced with a Firebase-enabled build.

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

FIRESTORE_PROJECT selects the shared Firebase project. FIRESTORE_DATABASE defaults to `(default)` and FIRESTORE_COLLECTION defaults to `complaints`. The Worker supports a server-only FIRESTORE_ACCESS_TOKEN when authorized Firebase server credentials are configured. Do not put tokens into browser JavaScript or Git.

The existing Firebase project currently permits unauthenticated reads, and the upstream mobile app uses mock authentication. Those existing Firebase rules were not changed. Production use requires authenticated resident identities and appropriate Firebase rules/server authorization; personnel website login alone does not secure the Firebase project.

The upstream app stores evidence as phone-local paths. Captions/type metadata appear in personnel details, but those files cannot be opened on another device until the mobile app uploads them to shared storage. HTTPS evidence URLs, when provided, can be opened. Email/SMS recovery and delivery remain unconfigured. Monthly PDF export downloads a PDF file directly with the selected period, status totals, category totals, weekly submissions, and resolution rate. It does not open the print dialog. PDF generation runs locally in the browser and excludes resident details.

Visual browser checks were unavailable because the computer/browser control service was disconnected. Build, syntax, API, live read-only connection, and Flutter tests were run.
