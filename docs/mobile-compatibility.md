# Mobile/personnel compatibility

Audited against `andredalman14-art/E-sumbong_MAD` commit `69e128a` (Isolate resident accounts and restore direct registration).

## Shared records

Mobile authentication is Firebase email/password using a normalized mobile-number login identifier. Resident profiles are `users/{uid}` and complaints are `users/{uid}/complaints/{referenceNumber}`. Firestore rules permit residents to read only their own data. Personnel access uses the authorized server; resident messages and follow-up requests are written directly by the resident app and do not call that server.

The personnel server queries the complaints collection group using a dedicated Firebase Authentication integration account. Firestore Rules v2 must include recursive wildcard matches for the `complaints` and `verificationRequests` collection groups. Local personnel sign-in, accounts, sessions, notifications, and legacy complaint records remain in SQLite. Mobile complaints are read and updated in place; no records or resident credentials are copied into the personnel database.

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
| residentMessages | Resident messages append directly; staff replies remain in `personnel.messages`; both apps merge the lists by ID |
| residentRequests | Follow-up, withdrawal, mediation and reopening requests append directly; staff decisions in `personnel.requests` override matching requests by ID |
| personnel | Assignment, priority, notes, history, staff replies, staff decisions and next-step checklist retained in the same document, preserving other personnel metadata |
| completedTaskIds | Residents can append their own checklist completion markers; staff views merge those markers with the matching task |

Personnel updates use an explicit field mask and an update-time precondition. Resident messages and requests can append one valid item per write; the rules limit these arrays to 200 messages and 100 requests. Resident checklist completion can add one marker to `completedTaskIds` on the owner's complaint, and the rules keep that list append-only with a 100-item limit. Other resident and personnel fields remain protected.

Existing Submitted/In Progress records remain readable and counted in reports. A mobile case must be changed to one of the three supported mobile statuses. Local legacy API cases retain their broader status workflow. The PDF summary includes For Verification and downloads directly.

## Registration and sign-in

All personnel registrations are immediately usable. An existing pending account is activated only after its correct password is checked; incorrect passwords cannot activate it. The old approved column is retained for database backward compatibility, but it no longer gates sign-in or assignment. Mobile-number inputs accept 09, 639 and +639 formats and normalize to the existing personnel database format, preventing duplicate accounts for different phone formatting.

The approval endpoint and pending-approval interface were removed. Firebase connectivity errors are shown in the sync banner and do not undo successful personnel sign-in.

## Server access

For local development, create the dedicated Firebase Authentication integration user listed in the personnel README and set its password in the personnel app's local `.env`. The server obtains and refreshes short-lived Firebase ID tokens through the Auth REST API. Local personnel accounts and sessions remain in SQLite. Publish the workspace `firestore.rules` in Firebase Console so this one integration account can access the complaint records it needs; residents retain owner-scoped access and write their messages and requests directly.

For another checkout, install dependencies with `npm.cmd ci`, copy `.env.example` to `.env`, set `FIRESTORE_INTEGRATION_PASSWORD`, then run `node scripts/build.mjs` and `npm.cmd run dev`. Keep `.env` local and do not commit it.

## Upstream limitations

The resident dashboard and case details listen to owner-scoped Firestore complaint snapshots, so status, history, messages, requests and next steps can update live. Personnel polls its separate web view every 10 seconds. Assignment and priority remain personnel-only details.

The mobile app uploads new evidence to shared Firebase Storage and stores its `storagePath` with the complaint, so authorized personnel can open it through the personnel portal. Older records that contain only phone-local paths remain metadata-only. Existing records are not silently edited or moved during this upgrade.

## Verification

`node --test tests/*.test.mjs` covers immediate registration, legacy pending accounts, mobile-number normalization, role isolation, scoped record collisions, owner-path updates, supported statuses, Manila incident dates, protected server access, pagination, conflict handling and direct PDF export. Tests use synthetic records in memory. `node scripts/check-mobile-connection.mjs` is a read-only check of live Firebase records; it prints only counts and never alters resident data.

### Resident ID review

Every authenticated personnel account, existing or newly registered, can review resident ID submissions and approve or reject them. The personnel role check remains required. Restart the personnel server after updating.

Account Verification polls for pending mobile submissions every 10 seconds while the page is visible. Reviewing the current submission updates its status and the resident's verification flag in one Firestore commit. The resident profile listens for that decision; a rejected resident may submit a corrected request.
