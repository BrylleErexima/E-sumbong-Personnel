# E-Sumbong personnel web app

Implements every frame in the provided PDF: login, create account, dashboard, complaint management, monthly reports, notifications, profile/settings, and logout confirmation. Adds complaint detail, officer assignment, status and priority updates, resident messages, follow-up/withdrawal/mediation request decisions, and activity history.

## Run on Windows

Requires Node.js 24 or newer (Node 26 was used). No npm dependencies are needed.

```powershell
cd C:\Users\63907\Downloads\Personnel\personnel-app
node scripts/build.mjs
node server.mjs
```

Open http://localhost:5173. Create the first personnel account to initialize the installation. Subsequent personnel accounts remain pending until an approved officer approves them in Profile. No default passwords or fake complaint records are included. Sessions use HttpOnly cookies; passwords use salted PBKDF2 hashing. Local data lives in `data/personnel.sqlite`; back up this file with the service stopped. Hosted deployment uses the DB binding and the included schema migrations.

```powershell
node scripts/build.mjs
node --test tests/workflow.test.mjs
node scripts/validate-artifact.mjs
```

The automated test uses an isolated in-memory database. It covers intake, role restrictions, resident ownership, assignment, messages, requests, decisions, resolution, notifications, profile changes, password changes, personnel approvals, and logout. It never inserts test records into the application database.

## Resident app connection

The reference repository is a Flutter UI prototype with MockAuthService and local ticket lists. It does not submit data to any server. The reference checkout is preserved separately at `../resident-reference` for comparison. This app provides the receiving service, with a native Flutter adapter at `integration/personnel_api.dart`. No changes have been pushed to the user's GitHub repository.

1. Copy the adapter into the Flutter app's `lib/services/` and create one shared instance.
2. Replace MockAuthService login/register calls with the adapter's login/register methods. Resident registration MUST send `role: resident` (the adapter does this).
3. In submit_complaint.dart, replace the step-3 local Navigator result with `await api.submitComplaint(fields)`. Send the full form, not just the category and description. Only show success after the API returns a complaint ID.
4. In dashboard.dart, remove the hardcoded ticket list and local ID generation. Load `api.complaints()` after login, after submission, and on refresh. Map all four server statuses: Submitted, Under Review, In Progress, Resolved.
5. Load complaint details/messages/requests from `api.complaint(id)` and notifications from `api.notifications()`. Use `sendMessage` and `request` for resident actions. A request approval records a decision; it does not automatically close a case. Personnel set Resolved with a resolution note when work is complete.

Use `http://10.0.2.2:5173` for an Android emulator connecting to this machine. A physical phone needs a reachable HTTPS host. The owner-private Sites preview requires the owner's platform login and is not an anonymous production mobile API. Deploy the same Worker to an appropriately configured host before connecting production residents. Enable INTERNET permission on Android; use cleartext HTTP only in an emulator/debug configuration.

### Submission fields

```json
{
  "category": "Noise",
  "fullName": "Resident name",
  "contact": "09123456789",
  "address": "Complete residential address",
  "purok": "Purok 4",
  "date": "2026-12-10",
  "time": "09:00",
  "location": "Incident location",
  "people": "Persons involved, if known",
  "description": "Description of the concern"
}
```

## API

All routes are under `/api`. Login/register are public. Native residents receive a bearer token at login; web personnel use a session cookie. Send JSON, and `Authorization: Bearer <token>` for native calls. Sessions expire after 24 hours. Responses use 400 for validation, 401 for authentication, 403 for authorization, 404 for missing records, and 409 for duplicate accounts or conflicting edits.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | /register | name, mobile, password, address, email; role resident or personnel |
| POST | /login | mobile, password |
| GET | /me | Current account |
| POST | /logout | Revoke current session |
| PATCH | /profile | name, email, address |
| POST | /password | current, password |
| GET | /personnel | Approved and pending officers (personnel only) |
| POST | /approve | id of verified personnel account |
| GET / POST | /complaints | List accessible records / resident submission |
| GET / PATCH | /complaints/:id | Read case / officer update: status, assigned, priority, note |
| POST | /complaints/:id/messages | text |
| POST | /complaints/:id/requests | type: Follow-up, Withdrawal, Mediation; reason |
| POST | /complaints/:id/decisions | request id, status Approved/Declined, note |
| GET | /notifications | Case activity visible to account |
| POST | /notifications/read | Mark activity read |

Monthly reports use complaint submission dates and current statuses. PDF export opens the browser print dialog; choose Save as PDF. Aggregate exports omit resident names, contact details, and descriptions.

## Operational limits

Email/SMS recovery and delivery are not configured; forgot-password directs personnel to the barangay office. Browser activity preferences are device-local. The supplied PDF's demo-only sign-in was replaced with real accounts. Official terms/privacy copy, account recovery, abuse throttling, verified resident identity, retention rules, and hosting access configuration require barangay operational setup before public service use. Evidence uploads are not included in the reference submission form. Visual browser verification could not run because the Windows desktop was locked; source syntax, build, HTTP, and workflow checks were completed.
