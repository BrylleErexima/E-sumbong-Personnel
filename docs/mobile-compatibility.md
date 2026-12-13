# Mobile/personnel compatibility

Audited against `andredalman14-art/E-sumbong_MAD` commit `69e128a` (Isolate resident accounts and restore direct registration).

## Shared records

Mobile authentication is Firebase email/password using a normalized mobile-number login identifier. Resident profiles are `users/{uid}` and complaints are `users/{uid}/complaints/{referenceNumber}`. Firestore rules permit residents to read only their own data. Personnel must access these records using the authorized server, not a resident token or unauthenticated requests.

The personnel server queries the complaints collection group using its dedicated service account. This includes both current owner-scoped complaints and old shared-root complaints, without copying or moving any data. Its local SQLite/hosted D1 database stores personnel credentials, sessions, notifications, and legacy API records. Firebase resident credentials are not copied into personnel tables.

| Mobile field | Personnel behavior |
| --- | --- |
| ownerId / parent users/{uid} | Original owner path preserved; separate stable case keys prevent collisions between residents |
| referenceNumber | Human-readable reference shown in lists/search/details |
| resident | Name, +63 contact, address and purok displayed from the submission |
| incident.date | Timestamp displayed as the incident date in Asia/Manila |
| incident.location / latitude / longitude | Address and coordinates retained |
| category / description | Latest category classification matched; legacy Other labels normalized for display; description remains a single stored field |
| answers / evidence | Values preserved; captions and available attachment URLs displayed |
| status | For Verification, Under Review, Resolved are the mobile editor's supported values |
| personnel | Assignment, priority, notes and history retained in the same document, preserving other personnel metadata |

Updates use an explicit field mask (`status`, `personnel`, `updatedAt`) and an update-time precondition. They never replace resident, owner, incident, description, answers or evidence fields. A conflicting edit returns HTTP 409 and requires reopening the case.

Existing Submitted/In Progress records remain readable and counted in reports. A mobile case must be changed to one of the three supported mobile statuses. Local legacy API cases retain their broader status workflow. The PDF summary includes For Verification and downloads directly.

## Registration and sign-in

All personnel registrations are immediately usable. An existing pending account is activated only after its correct password is checked; incorrect passwords cannot activate it. The old approved column is retained for database backward compatibility, but it no longer gates sign-in or assignment. Mobile-number inputs accept 09, 639 and +639 formats and normalize to the existing personnel database format, preventing duplicate accounts for different phone formatting.

The approval endpoint and pending-approval interface were removed. Firebase connectivity errors are shown in the sync banner and do not undo successful personnel sign-in.

## Server access

The dedicated service account is `esumbong-personnel@baryolink-9d2ed.iam.gserviceaccount.com` with `roles/datastore.user` on this Firebase project. Keys stay in ignored local data or the hosted secret `FIREBASE_SERVICE_ACCOUNT_JSON`. Tokens are minted on the server and refreshed automatically. No service credentials are sent to browsers. Firebase owner-isolation rules were not loosened.

For another checkout, install dependencies with `npm.cmd ci`, provide the authorized service-account JSON outside Git, set `FIREBASE_SERVICE_ACCOUNT_FILE` or use `data/firebase-service-account.json`, then run `node scripts/build.mjs` and `node server.mjs`. Cloning the public repository does not clone a private server credential. `.env.example` lists configuration keys; use `node --env-file=.env server.mjs` to load a local environment file if desired.

## Upstream limitations

The current mobile app loads complaints when its dashboard fetches data; it does not subscribe to live updates. Reopen/refresh it to see the latest status. Personnel polls every 10 seconds. Staff notes are saved but the current mobile UI does not render the personnel metadata; the portal calls these case notes rather than promising a resident chat message.

The mobile app stores evidence paths on the resident device. Captions/type metadata are available, but device-local files cannot be opened remotely until the mobile app uploads them to shared storage. Existing records are not silently edited or moved during this upgrade.

## Verification

`node --test tests/*.test.mjs` covers immediate registration, legacy pending accounts, mobile-number normalization, role isolation, scoped record collisions, owner-path updates, supported statuses, Manila incident dates, protected server access, pagination, conflict handling and direct PDF export. Tests use synthetic records in memory. `node scripts/check-mobile-connection.mjs` is a read-only check of live Firebase records; it prints only counts and never alters resident data.

### Resident ID review

Set `VERIFICATION_REVIEWER_IDS` on the personnel server to the comma-separated portal user IDs of authorized reviewers. Use the ID from the officer's authenticated `/api/me` response after confirming their identity; this is the personnel account ID, not the resident's Firebase UID or a phone number. Open signup alone does not authorize access to residents' identity documents. The server also needs the Firebase credentials described above. Restart the local server or redeploy the worker after changing its configuration.

Account Verification polls for pending mobile submissions every 10 seconds while the page is visible. Reviewing the current submission updates its status and the resident's verification flag in one Firestore commit. The resident profile listens for that decision; a rejected resident may submit a corrected request.
