# SpecimenSafe
Web-based patient identification, blood specimen labeling and tracking
Product and technical specification, version 0.4 for the RIC hackathon team

The team observed staff manually labeling blood samples at RIC. In an emergency, someone copying patient details onto a label can transpose digits or carry the previous patient’s details forward. SpecimenSafe aims to reduce repeated typing while keeping staff responsible for checking the match.

## What a patient QR scan retrieves
An authorized staff member can upload a patient QR image, use a built-in camera or type a patient ID. The website reads the reference and asks FastAPI for the matching SQLite record. Staff can then check the patient’s details and register a specimen without retyping the name or medical record number.

The demo uses fictional patients registered in SpecimenSafe. A QR image from RIC cannot retrieve hospital records on its own. That requires RIC’s code format, an approved data source and permission to access it. Unknown codes stop the lookup.

## Why there are two QR codes
A patient has one active patient code. Each specimen has its own code. If Mira Example has two samples, scanning her patient code opens her record. Scanning the second specimen code opens only the second sample and its linked patient.

Scanning both codes lets the software compare their stored relationship. Staff still need to check the person and physical sample independently. A matching pair can be attached to the wrong sample.

## Scope and evidence
The [WHO guidelines on drawing blood](https://www.who.int/publications/i/item/9789241599221) describe the potential seriousness of clerical errors. The team has no measured RIC error rate or evidence of a clinical improvement. The evaluation will measure transcription, time and incorrect labels in simulations.

Sections 1–5 describe the staff workflow. Sections 6–9 specify the software and data controls. Sections 10–11 cover testing and delivery. This is a design for a browser-based prototype. The implemented demo uses a shared database. Clinical validation remains pending.

# 1. Roles, navigation and dashboard
Every staff member signs in with a named account. FastAPI checks permissions on each operation. The interface shows only the actions available to that role. The demo covers one fictional facility.

| Role | Available actions |
| --- | --- |
| Administrator | Manage staff accounts, register patients, issue patient codes, create specimens, scan and compare records, cancel eligible specimens, review audit events and view aggregate reports. |
| Doctor | Find a patient, place an urgent or routine test order, cancel an unfilled order and review its progress. |
| Collection staff | Register or find a patient, issue a patient QR, add a specimen, confirm collection, generate labels, compare records and dispatch a sample. |
| Lab technician | Look up codes, compare records, receive or reject specimens and record testing progress. Patient details are limited to the information needed for the task. |

## Pages and primary actions
- Dashboard shows tasks for the current role. Collection staff see pending collections. Lab staff see incoming samples. Administrators see totals and recent exceptions.
- Patients provides registration, search, profile, patient QR and specimen history. The profile includes an “Add specimen” action for authorized roles.
- Orders lists the requested tests, priority, patient, doctor and current processing status. Filter by pending orders or search by reference.
- Specimens supports paginated lists, exact specimen ID search, date and status filters, label preview and a chronological history of changes.
- Scan opens the camera, image upload and manual entry options. Verify compares two codes. Laboratory reception lists outstanding arrivals.
- Administration provides staff access controls, audit history, reports and facility settings. Keep record identifiers out of aggregate reports.

## Dashboard definitions
Show registered patients, today’s collections, specimens in transit, completions, rejections and mismatch events. Count unique specimens per transition and count each distinct comparison attempt once. Display the date range and facility time zone. Summarize the last seven days in a trend chart with a table alternative.

# 2. Register or find a patient
## Registration
1. Search by exact patient ID or medical record number (MRN) before creating a patient. Allow authorized registration staff to search by name. Never preselect a result.
2. Enter full name, birth date and MRN. Keep leading zeros. Reject future birth dates or duplicate MRNs. If name and birth date match an existing record, ask staff to review the match before continuing. Never merge records automatically.
3. Review the details against a separate fictional case card. Save the patient and issue a permanent patient ID plus an active QR token. Record the creator and time.
4. Show the patient profile. Offer “Show patient QR”, “Download QR” and “Add specimen”. A staff member can reuse the patient QR across visits until it is revoked.

## Example lookup result
| Field | Fictional patient record |
| --- | --- |
| Patient ID | PAT-000123 |
| Name | Mira Example |
| Date of birth | 1994-03-08 |
| MRN | DEMO-0042 |
| Source | SpecimenSafe demo database |

## Returning patient
Open “Find patient” and choose camera, upload or manual ID. A successful lookup shows the current registered details. Compare the full name, date of birth and MRN with the independent case card. Select “Confirm patient” only when they agree. A mismatch clears the selection and records the stop.

If lookup fails, clear old results and offer another search. A failed scan must never create a patient automatically. Changing the selected patient clears any draft specimen after a warning. Use fresh confirmation for every new specimen.

# 3. Create a specimen and label
## Test orders
The doctor selects the patient and places one order per intended tube. The request specifies a specimen type, one or more test names and priority. A unique order reference follows that tube. A doctor can cancel their own pending order with a reason. An active order can be registered only once.

## Collection workflow
1. From the confirmed profile, choose “Add specimen”. Keep the name, MRN and birth date visible and read-only. FastAPI obtains these values from the patient record.
2. Select the pending order and enter a unique accession. FastAPI copies the ordered type and tests. The demo assigns one accession per sample. Save as Registered to reserve a unique specimen ID.
3. Scan the patient QR or independently enter the patient ID before collection. If identity matches, enter the collection date, time, time zone and collector ID. Reject missing values, a future time or a time before birth.
4. Review the patient and sample together. Choose “Confirm collection and generate label”. FastAPI records the Collected status and issues the specimen QR. A retry returns the same committed result.
5. Preview the label and choose “Download PNG” or “Print”. A second specimen starts with a blank form and receives a new ID. Reopening a label preserves its ID.

## Example digital label
| Field | Fictional example |
| --- | --- |
| Banner | DEMO ONLY |
| Specimen ID | SPC-000456 |
| Patient and MRN | Mira Example / DEMO-0042 |
| Accession | ACC-107 |
| Specimen and test | Whole blood / CBC |
| Collected | 2026-01-15 09:25 UTC by C-01 |
| QR contents | Opaque specimen token only |

Keep the human-readable ID beside the QR. Preserve clear margins, avoid clipping names and show a single label in print preview. The example fields require RIC review before live use. A downloaded image may become stale. Retrieve the current status before acting on it.

# 4. Scan and compare QR codes
## Three ways to retrieve a record
| Method | Browser behavior |
| --- | --- |
| Live camera | Request permission after “Start scanning”. Prefer the rear camera on phones. Show a preview, frame, stop button and camera switch where supported. |
| Image upload | Decode one QR from a PNG or JPEG locally. Limit files to 5 MB for the demo. Reject unreadable or ambiguous images and offer another attempt. |
| Manual ID | Accept an exact PAT- or SPC- reference in its matching field. Preserve leading zeros. Submit through the same authorized lookup service. |

On /scan-specimen, pause after the first detection. Ignore duplicate frames and outdated responses. Send only the decoded reference to FastAPI. Clear old results before a new lookup. Stop camera tracks after success, when switching cameras, on exit and on sign-out. Offer upload and manual entry if camera access fails.

## Compare patient and specimen
1. Open “Verify”. Obtain the expected patient independently from the patient QR or patient ID. Never populate this side from the specimen’s linked patient.
2. Scan or enter the specimen separately. FastAPI resolves both records, validates their types and compares the selected patient ID with the specimen’s stored patient link.
3. If they agree, display “Records match” with the specimen ID, patient details and current status. Require staff confirmation before any permitted transition.
4. If they differ, show “Patient mismatch. Processing blocked.” Log the attempt, clear the prior authorization and require a fresh comparison. Do not offer an override or automatically change the specimen’s state.

An unknown, expired or revoked code cannot authorize an action. A successful scan retrieves data only. It never records receipt, dispatch or completion by itself.

# 5. Specimen lifecycle and exceptions
Each transition requires a separate staff action. FastAPI checks role, current state and record version before saving. Store the previous state, new state, actor and time with each change.

| Target state | Permitted action |
| --- | --- |
| Registered | Collection staff or an administrator saves a new sample request for a confirmed patient. No active specimen QR exists yet. |
| Collected | Collection staff or an administrator confirms collection details for a registered record. Issue the QR and label snapshot. |
| In transit | Collection staff checks both codes on a collected specimen and explicitly dispatches it. |
| Received at lab | Select the expected incoming record and scan only the specimen. Confirm receipt after FastAPI checks its link, patient, specimen type and test against the selected order. |
| Under testing | A lab technician starts work on a received sample. The demo records status only. |
| Completed | A lab technician marks testing complete. No test result is stored. |
| Rejected | A lab technician records a reason against an in-transit or received sample. Block further processing. |
| Cancelled | An administrator cancels a registered or collected specimen with a mandatory reason. Prevent dispatch. |

## Recovery and corrections
Completed, rejected and cancelled records are final. Preserve their history and prevent new label exports. An authorized lookup of an existing code can show the final status. Never reuse an ID or silently change its patient link.

If staff suspect a wrong label, stop work and report the issue. An explicit report places a hold on the specimen. A hold blocks movement and printing pending administrator review. Log the review outcome and reason. Release requires fresh identity checks. Any replacement needs a separate authorized accession and a new specimen.

# 6. Web architecture and QR generation
Run one FastAPI instance with one shared database per deployment. Browsers sign in separately and do not pair. Serve Next.js and route same-origin API requests to FastAPI. Keep the SQLite file outside public directories. Only the backend opens it.

| Component | Responsibility |
| --- | --- |
| Next.js and React | TypeScript pages for staff workflows. Use Tailwind CSS and shadcn/ui for responsive forms, tables, dialogs and status indicators. |
| Browser scanner | Use ZXing on the browser’s video frames and uploaded images. Handle camera and file decoding locally. Never transmit camera frames or uploaded QR images. |
| FastAPI | Validate input, authenticate staff, enforce permissions, resolve codes, compare records and control specimen transitions. |
| Python QR service | Use qrcode with Pillow to render a high-resolution PNG on demand. Use a clear quiet zone, dark modules on white and test readability after resizing. |
| SQLite | Own patient links, specimen state, token assignments, retry results and events. Apply migrations and enable foreign keys on every connection. |

## QR format and storage
Encode a version, record type and random opaque token. Keep names, medical details and human-readable IDs out of the QR payload. The printed ID remains available for manual lookup. Reject unrelated URLs, arbitrary text and the wrong record type.

Generate each image from the stored active token. A download reuses that token. An authorized replacement revokes the old token and records the reason. Avoid public image folders and permanent PNG copies on the backend.

## Device requirements
Image upload and manual entry support a camera-free demonstration. Browser printing is optional. For live camera access, use HTTPS on the demo phone or tablet. Localhost can be used on the development device. See [MDN browser camera requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

# 7. SQLite data dictionary
Use internal keys for relationships and unique text references for display. Preserve leading zeros. Store dates as YYYY-MM-DD and timestamps in UTC. Convert to the selected facility time zone for display.

| Table | Essential fields and constraints |
| --- | --- |
| users | id, unique username, password_hash, role, active. Preserve account references when staff leave. |
| sessions | token_hash, user_id, last_seen_at, expires_at, revoked_at. Link every session to one user. |
| patients | id, unique patient_ref, unique mrn, full_name, dob, active, version, created_by, created_at, updated_at. |
| orders | id, unique ref, pid, doctor, kind, test, priority, created, unique sid once registered, cancelled, unique request_key. |
| specimens | id, unique specimen_ref, patient_id, unique accession, specimen_type, test_name, collector_id, collected_at, status, held, version, label_snapshot, created_by, created_at, updated_at. |
| qr_codes | id, unique token, patient_id or specimen_id, issued_at, revoked_at, reason_code. Require exactly one owner and at most one active token per owner. |
| checks | id, session_id, patient_id, specimen_id, record versions, purpose, expires_at, used_at. Allow patient-only confirmation before registration. |
| submissions | user_id, operation, retry_key, request_digest, result_ref. Make the user, operation and key combination unique. |
| events | id, actor_id, patient_id, specimen_id, event_type, previous_state, new_state, outcome, reason_code, occurred_at. Permit missing links for unknown scans. |

## Integrity rules
One patient can have many specimens. Require a valid patient foreign key and prevent deletion of linked records. Index specimen history by patient and date, reception by status and date, and events by time. Generate permanent PAT- and SPC- references on the server with unique constraints.

# 8. FastAPI contract
Use JSON under /api/v1 except for PNG responses. Require authentication on every route except sign-in. Use internal IDs in route paths. Send QR tokens in request bodies and exclude them from logs.

| Method and route | Purpose and response |
| --- | --- |
| POST /sessions | Sign in and return role and session cookie. DELETE /sessions/current revokes the session. |
| POST /patients | Register a patient and issue a QR token. Return 201 with patient reference and code access link. |
| POST /patients/search | Search by MRN, patient ID or name. GET /patients/{id} returns the authorized profile and specimen history. |
| POST /orders | A doctor places an order for a patient. GET /orders lists requests and their progress. POST /orders/{id}/cancel withdraws a pending request with a reason. |
| POST /specimens | Accept patient ID, confirmation check, pending order, accession and retry key. Copy type and tests from the order. Return 201 with the registered specimen. |
| GET /specimens | Return a paginated list. GET /specimens/{id} returns permitted details and status history. |
| POST /scan | Resolve a typed reference or decoded token for the expected record type. Return authorized details and current status. |
| POST /checks | Confirm patient selection, compare an independent patient and specimen for dispatch, or match a specimen against its expected order for receipt. Return a short-lived check ID only on success. |
| POST /specimens/{id}/transitions | Check target status, version and any required check ID, collection fields or reason. Return updated status and label access when eligible. |
| GET /codes/{id}/png | Return an authorized QR image. POST /specimens/{id}/exports records a print or download request and returns eligible label data. |
| POST /specimens/{id}/holds | Report or resolve a hold with a reason. Restrict resolution to administrators. |
| GET /events | Return paginated administrator audit history. GET /reports/summary returns aggregate counts. |

Use 401 for expired sessions, 403 for forbidden actions, 404 for unknown authorized lookups, 409 for state conflicts, 422 for invalid fields and 503 for unavailable storage. Include a safe message and correlation ID.

# 9. Privacy and failure handling
## Protect patient information
Use fictional records throughout development and demonstrations. Restrict each response to the current role. A QR token alone grants no access. Check authorization before disclosing whether a matching record exists.

Use a maintained password hashing library, HTTP-only same-site cookies, secure transport for hosted demos and CSRF protection for writes. Revoke idle sessions after 15 minutes. Clear patient data on sign-out. Keep names, images, tokens and request bodies out of analytics and diagnostic logs.

## Handle interruptions safely
| Event | Required behavior |
| --- | --- |
| Two staff submit together | Check the version and accession inside a write transaction. Commit the business change, event and retry result together. Reject competing updates. |
| Response lost | Reuse the same retry key. Return the original result for an identical request. Reject changed input with that key. Confirm status before trying again. |
| QR rendering fails | Reopen the saved record and render its existing token. Never issue a second specimen to repair an image. |
| Missing record or outage | Clear old results, stop processing and offer retry. No offline approval or provisional label is permitted. |
| Stale identity check | Bind checks to the session, record versions and purpose. Expire after two minutes. Consume once and invalidate when selection changes. |
| Old label or leaked code | Block revoked tokens. Require an administrator to authorize replacement. Prior downloads cannot be recalled. |

## Audit trail
Record account changes, lookups, registration, comparisons, mismatches, holds, transitions, token replacement and export requests. Record the print request separately from any claim of physical printing. Keep events append-only through the application. Use no-store responses for records and QR images.

# 10. Acceptance tests
Use fictional fixtures in an isolated database. Record the build, device, browser, expected outcome, actual result and evidence. All tests below are planned.

| Case | Action and expected outcome |
| --- | --- |
| T1 | Register two people with the same name and distinct MRNs. Block reuse of an MRN. Verify the correct profile opens after uploading each patient QR. |
| T2 | Enter two accessions for one patient. Confirm collection. Expect distinct specimen IDs and QRs. Each scan returns only its intended sample. |
| T3 | Compare the second person’s patient code with the first person’s specimen. Show mismatch, log the event and block dispatch. No status change occurs. |
| T4 | Compare a matching pair, then dispatch and receive with separate checks. Reject a skipped transition, reused check or simultaneous second receipt. |
| T5 | Reject or cancel an eligible specimen with a reason. Try an old image. Show final status and prevent further processing or export. |
| T6 | Test PNG and JPEG upload, manual ID, unknown and revoked codes, wrong code types and multiple codes. Clear stale results on failure. |
| T7 | Test Android, iPhone and laptop cameras over HTTPS. Deny access, switch cameras, exit and restart. Confirm one lookup per scan and no video upload. |
| T8 | Retry a timed-out save and interrupt QR rendering. Confirm one committed record. Simulate audit write failure and verify rollback. |
| T9 | Check expired sessions, role restrictions, hold and release, reprints, account deactivation and report totals against audit events. |
| T10 | Verify keyboard access, visible focus, non-color warnings, long names and 200% zoom. Decode downloaded labels and check optional print output where available. |

## Proposed acceptance criteria
Require all core workflows to pass. Mark untested devices and optional printing explicitly. For 100 local lookups across 1,000 fictional patients, target a 95th percentile below one second excluding image capture. Report observed results separately.

# 11. Hackathon demo and delivery
## Three-minute demonstration
1. Register Mira Example, born 1994-03-08, with MRN DEMO-0042. Save her patient QR. Upload that image to retrieve her registered details and compare them with the case card.
2. Create ACC-107 for whole blood and CBC. Confirm collection and save its specimen QR. Repeat for ACC-108, serum and glucose. Show both records under one patient.
3. Select another Mira Example with MRN DEMO-0043 and birth date 1988-11-21. Scan the first specimen QR. Show the mismatch warning and blocked dispatch.
4. Restart with the correct patient and sample. Confirm dispatch. Sign in as a lab technician, compare the pair again and confirm receipt. Show the updated timeline and mismatch count.

## Build sequence
| Phase | Deliverable |
| --- | --- |
| 1. Core application | Next.js pages, FastAPI sessions and roles, SQLite migrations, patient and specimen registration, QR generation and all three lookup methods. |
| 2. Verification | Independent patient checks, mismatch blocking, duplicate protection, audit events and retry handling. |
| 3. Laboratory | Explicit transitions, reception queue, exception handling, holds, cancellation and rejection. |
| 4. Demonstration | Dashboard, reports, responsive layout, export and optional printing. Deliver setup instructions, configuration, API schemas and a test report. |

## Decisions for RIC
Confirm the hospital code format and data source, identity checks, accession rules, label fields, permissions, emergency procedures and retention policy. Confirm how lab staff obtain an independent patient reference. Review storage and concurrency before scaling.

To evaluate the prototype, compare equivalent manual and QR tasks using fictional cases. Record correct labels, errors, stopped mismatches and median completion time. Clinical use requires separate authorization, integration testing and validation with RIC.
