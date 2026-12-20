# SpecimenSafe

Product and technical specification, version 1.1

## Emergency labeling at Rawalpindi Institute of Cardiology

Our team observed staff copying patient details onto blood tubes by hand even though emergency patients already had hospital barcodes. Each transcription takes time and creates another opportunity to mix up two records. We have no measured error rate or evidence of time savings at RIC.

SpecimenSafe lets a collector use an existing patient barcode to retrieve the hospital record, select the requested test and print a tube sticker on one screen. Staff need no second registration at the collection workstation.

## What the integration does

The [simulated hospital portal](https://specimensafe.onrender.com/hospital) owns the fictional patient record, wristband token and doctor’s order. [SpecimenSafe](https://specimensafe.onrender.com/) reads the hospital API, tracks each specimen and reports the latest lab status back to the hospital. Each application has its own FastAPI service and SQLite database.

A patient has one active wristband QR. Every collected tube gets its own QR. Two tubes from the same person share a patient reference but have different specimen references. A scan looks up the record. Staff must explicitly confirm actions such as dispatch and receipt.

## What a match establishes

A match confirms the association stored in the system. It cannot verify the physical contents of a tube. Staff must independently check the person and sample. The lab records testing progress only. The demo produces no diagnostic results.

Use fictional records only. The public accounts share one demonstration facility. The prototype has no access to RIC systems and no approval for patient care. A production integration would require an approved source, identifier mapping, access controls and device validation.

# 1. Roles, navigation and dashboard

The demo provides four shared role accounts. Each browser signs in separately. FastAPI checks permissions on each operation. The interface shows only the actions available to that role. The demo covers one fictional facility.

| Role | Available actions |
| --- | --- |
| Administrator | Manage staff accounts, register patients, issue patient codes, create specimens, scan and compare records, cancel eligible specimens, review audit events and view aggregate reports. |
| Doctor | Find a patient, place an urgent or routine test order, cancel an unfilled order and review its progress. |
| Collection staff | Register or find a patient, issue a patient QR, add a specimen, confirm collection, generate labels, compare records and dispatch a sample. |
| Lab technician | Look up codes, compare records, receive or reject specimens and record testing progress. Patient details are limited to the information needed for the task. |

## Where each role starts

At the main site, Admin and Collection open Emergency Mode. Doctor opens the hospital portal and Lab opens the dashboard. Opening /hospital directly starts in the portal. Both interfaces share the browser session. Use a second browser profile or device to keep another role signed in.

## Pages and primary actions

- Dashboard shows facility counts, a work queue and recent specimens. Open Reception for incoming tubes.
- Patients provides registration, search, profile, patient QR and specimen history. The profile includes an “Add specimen” action for authorized roles.
- Orders lists the requested tests, priority, patient, doctor and current processing status. Filter by pending orders or search by reference.
- Specimens supports paginated lists, exact specimen ID search, date and status filters, label preview and a chronological history of changes.
- Scan QR opens the camera, image upload and manual entry options. Verify compares two codes. Laboratory reception lists outstanding arrivals.
- Administration provides staff access controls, audit history, reports and facility settings. Keep record identifiers out of aggregate reports.

## Monitoring

Reports summarize facility activity over seven days. Dashboard and Reception refresh periodically while visible. The hospital portal shows API availability, queued specimen updates and order status. Use Retry sync to request delivery after an interruption.

# 2. Identify the patient and select the order

## Existing hospital record

In Emergency Mode, choose Camera, Upload or Manual. Scan a patient QR or a horizontal Code 128 barcode containing a demo patient ID or medical record number (MRN). Manual entry accepts the patient ID or MRN. Keep leading zeros.

The gateway requests the patient from the hospital API. Check the full name, age, patient ID and MRN against the fictional case. Select the intended pending order by its ORD reference, especially when several requests have the same test name. Choose Start over if any identifier differs. Failed lookups must clear the selection and cannot create patients.

## New fictional record

Only register a new patient when the hospital does not already have the record. As Admin or Collection, open Hospital portal, then Register patient. Supply full name, date of birth (DOB) and a unique MRN. The server rejects future birth dates and duplicate MRNs. Review a matching name and birth date before proceeding.

The hospital assigns a PAT reference and a wristband QR. Open Patient QR and choose Download or Print. The preview and output show DOB and current age together. A saved PNG cannot update itself. Generate a fresh copy when the age changes.

## Test requests

| Request source | Required action |
| --- | --- |
| Hospital doctor | Choose New test order, find the patient and select Place test order. Enter priority, specimen type and tests. Submit one order per tube. Only the ordering doctor may cancel a pending order with a reason. |
| External request | For an urgent request made outside the app, Admin or Collection confirms the request, test and specimen type in Emergency Mode. The history distinguishes an external request from a doctor-entered order. Reuse any matching pending order. |

Each order can cover multiple tests on one tube. Another tube requires a separate order. A cancelled or previously used order cannot register a new tube.

# 3. Collect and print the tube sticker

## Emergency Mode

Within two minutes of lookup, select the requested test and confirm the simulated patient, order, tube and collection. Choose Confirm & print sticker. The server assigns the accession and SPC reference, records the signed-in collector and current time, then marks the tube Collected. The browser opens the print dialog.

Cancelling the dialog leaves the collection saved. Print again reuses the existing tube. Open specimen continues to verification. Next patient clears the screen. If a response times out, check specimen history before starting another request.

## Standard collection

From the patient profile, choose Add specimen. Select a pending order and supply a unique accession. Register specimen reserves an SPC reference and copies the requested type and tests. At Confirm collection, scan the wristband or enter an independent patient ID. Verify the collector and time, then choose Confirm & generate label. A mismatch blocks collection.

## Patient QR and tube sticker

| Printed field | Patient wristband and specimen sticker |
| --- | --- |
| Both labels | Demo warning, full name, MRN, human-readable reference and distinct QR. The QR contains a lookup token. |
| Patient QR | PAT reference, DOB in YYYY-MM-DD format and current age in completed years, calculated in the facility time zone at generation. |
| Tube sticker | SPC reference, age at collection, accession, type, tests, collection time and collector. Omit DOB. Reprints preserve the collection age across birthdays. |

The fictional live test showed Malik Ali, DOB 1997-07-18 and age 29 on the patient label. The CBC tube showed Malik Ali and age 29 without DOB. Print and Download produced matching images for each label. The test verified browser output. Physical size, readability and adhesion still require testing on the intended printer and tube.

# 4. Scan and compare QR codes

## Three ways to retrieve a record

| Method | Browser behavior |
| --- | --- |
| Live camera | Request permission after “Start scanning”. Prefer the rear camera on phones. Show a preview, frame, stop button and camera switch where supported. |
| Image upload | Decode one QR from a PNG or JPEG locally. Limit files to 5 MB and 20 megapixels. Reject unreadable or ambiguous images and offer another attempt. |
| Manual ID | Accept an exact PAT- or SPC- reference in its matching field. Preserve leading zeros. Submit through the same authorized lookup service. |

In Emergency Mode, also accept Code 128 for patient lookup. On /scan-specimen, pause after the first detection. Ignore duplicate frames and outdated responses. Send only the decoded reference to FastAPI. Clear old results before a new lookup. Stop camera tracks after success, when switching cameras, on exit and on sign-out. Offer upload and manual entry if camera access fails.

## Compare patient and specimen

1. Open “Verify”. Obtain the expected patient independently from the patient QR or patient ID. Never populate this side from the specimen’s linked patient.
2. Scan or enter the specimen separately. FastAPI resolves both records, validates their types and compares the selected patient ID with the specimen’s stored patient link.
3. If they agree, display “Records match” with the specimen ID, patient details and current status. Require staff confirmation before any permitted transition.
4. If they differ, show “Patient mismatch. Processing blocked.” Log the attempt, clear the prior authorization and require a fresh comparison. Do not offer an override or automatically change the specimen’s state.

An unknown or revoked code cannot authorize an action. A successful scan retrieves data only. It never records receipt, dispatch or completion by itself.

# 5. Specimen lifecycle and exceptions

Emergency Mode combines registration and collection. Later transitions require separate staff confirmation. FastAPI checks role, current state and record version before saving. Store the previous state, new state, actor and time with each change.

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

If staff suspect a wrong label, stop work and report the issue. An explicit report places a hold on the specimen. A hold blocks movement and printing pending administrator review. Log the review outcome and reason. Release requires fresh identity checks. A new tube requires a separate order and accession. Replacing a damaged QR on an existing tube revokes its old token and preserves the specimen ID.

# 6. Web architecture and integration

## Service boundaries

| Component | Responsibility |
| --- | --- |
| Next.js and React | Provide the hospital portal and SpecimenSafe workspace. The browser assembles printable labels from authorized JSON and QR images. |
| Browser scanner | Decode frames and uploaded files locally with ZXing and available browser support. Send the decoded reference for lookup. |
| SpecimenSafe API | Authenticate staff, enforce roles, call the hospital API, compare records, track specimens and audit staff actions. Generate QR images with Python qrcode and Pillow. |
| Hospital API | Issue patient references and tokens, resolve patients, store orders and accept lab updates. The service is private to the gateway. |

## How the services exchange data

The browser uses same-origin requests under /api/v1. The gateway sends authenticated JSON requests to HIS_URL. Configure the same HIS_KEY on both services. The browser never receives this key. Each service opens only its own database.

On first contact the gateway imports existing demo patients, active wristband tokens and orders into an empty hospital database. A stored dataset identifier prevents accidental pairing with another populated hospital. Back up and restore the two volumes together.

Specimen changes queue the latest status in the same local transaction. After saving, the gateway sends updates to the hospital. Acknowledged items leave the queue. The hospital checks the order, patient, type and test, then uses the specimen version to prevent late updates from replacing newer progress.

## QR format and storage

Encode a version, record type and random opaque token. Keep names, medical details and human-readable IDs out of the QR payload. The printed ID remains available for manual lookup. Reject unrelated URLs, arbitrary text and the wrong record type.

Generate each image from the stored active token. A download reuses that token. An authorized replacement revokes the old token and records the reason. Avoid public image folders and permanent PNG copies on the backend.

## Device requirements

Image upload and manual entry support a camera-free demonstration. Browser printing is optional. For live camera access, use HTTPS on the demo phone or tablet. Localhost can be used on the development device. See [MDN browser camera requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

# 7. SQLite data dictionary

Use numeric keys for relationships, text references for display, YYYY-MM-DD for birth dates and UTC timestamps for events. The facility time zone determines the date for age calculations and reporting. The initial zone is Asia/Karachi.

## Hospital service, hospital.db

| Table | Purpose and constraints |
| --- | --- |
| source | Identifies the paired dataset. A different dataset cannot silently adopt this hospital. |
| patients | Unique ref, MRN and current patient token. Stores full name, DOB, creator, creation time and version. |
| orders | Unique reference and request key, patient ID, ordering source, type, test, priority, creation and cancellation times. |
| lab | Specimen ID, unique specimen reference and order ID, last accepted status, version and update time. |

## SpecimenSafe service, specimens.db

| Table | Purpose and constraints |
| --- | --- |
| users, sessions | Staff accounts, password hashes, assigned roles and active flags. Session keys link to users and last activity. |
| patients, orders | Local copies for relationships, history and labels. A unique specimen link limits each order to one tube. |
| specimens | Unique reference and accession, patient link, test, type, status, hold flag, version, creator, collector, times and collection snapshot. |
| codes | Exactly one patient or specimen owner. At most one active token per owner. Track issuance and revocation. |
| checks, retries | Session, purpose, versions and expiry for single-use approvals. Retry keys map a staff request and digest to its saved specimen. |
| events, facility | Actor, action, record links, detail and time. Facility settings supply the display name and time zone. |
| integration, outbox | Dataset pairing and initialization state. One queue entry per specimen awaiting delivery. |

New collections preserve age in the snapshot. Older records without a saved age use DOB and the recorded collection time to calculate it. The current patient age can therefore differ from the age on an earlier specimen.

# 8. FastAPI contract

The public API uses /api/v1, a session cookie and the x-specimensafe header set to 1 on writes. Use numeric IDs in paths and decoded references in request bodies. The [full API reference](https://github.com/maliksaadnaeem937/Aspire-Hackathon/blob/main/API.md) documents the compatibility aliases and private hospital routes.

| Gateway route | Purpose |
| --- | --- |
| POST /sessions | Sign in. GET /me returns staff and facility details. DELETE /sessions/current signs out this browser. |
| /hospital/patients | POST to register. POST /hospital/patients/search to find an existing record. GET /hospital/patients/{id} for a profile, pending orders and history. |
| /hospital/orders | POST to place a doctor order. GET to search progress. POST /hospital/orders/{id}/cancel with a reason to cancel a pending request. |
| POST /emergency/lookup | Resolve a patient token, ID or MRN. Return name, age, identifiers, pending orders and a two-minute check. |
| POST /emergency/collect | Submit the lookup value, check, confirmation, type, test and order or external flag. Return the collected specimen. |
| /specimens | POST to register through the standard path. GET to list. GET /specimens/{id} returns details and history. |
| POST /scan and /checks | Resolve one reference or compare independently supplied records. Successful checks grant short-lived approval for a specific purpose. |
| /specimens/{id} | POST to /transitions or /holds under this path. Include the version and any required verification, collection details or reason. |
| GET /codes/{id}/png | Retrieve the active QR image. POST /codes/{id}/replace rotates a token with administrator approval. |
| POST /patients/{id}/exports | Record Print or Download and return patient fields including DOB and current age. The corresponding specimen export supplies age at collection. |
| GET /hospital/status | Retry pending updates and return availability, queue size and recent hospital order information. |

An unknown reference returns 404. A state conflict returns 409. A comparison of different patients can return HTTP 200 with match set to false. Never treat HTTP success alone as permission to proceed.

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
| Missing record or outage | Clear old results, stop processing and offer retry. A missing hospital connection blocks fresh patient lookups. Already saved lab updates remain queued. Retry every 30 seconds or use Retry sync. |
| Stale identity check | Bind checks to the session, record versions and purpose. Expire after two minutes. Consume once and invalidate when selection changes. |
| Old label or leaked code | Block revoked tokens. Require an administrator to authorize replacement. Prior downloads cannot be recalled. |

## Cross-service recovery

The hospital and specimen stores commit independently. An interrupted collection can leave a hospital order pending. Check both specimen history and pending orders before retrying. Reuse the request if it already exists.

## Audit trail

Record account changes, lookups, registration, comparisons, mismatches, holds, transitions, token replacement and export requests. Record the print request separately from any claim of physical printing. Keep events append-only through the application. Use no-store responses for records and QR images.

# 10. Acceptance tests

Use isolated fictional data. The [test matrix](https://github.com/maliksaadnaeem937/Aspire-Hackathon/blob/main/TEST_CASES.md) separates automated checks from physical device and accessibility checks. Record the build, browser, expected behavior and evidence.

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

## Label and recovery checks

Check DOB and current age on the wristband before and after a birthday. Verify that tube exports retain age at collection and omit DOB. Stop the isolated hospital service, save a hold and verify that one queued update reaches the hospital on recovery.

## Acceptance criteria

Require all core workflows to pass. Mark untested devices and optional printing explicitly. For 100 local lookups across 1,000 fictional patients, target a 95th percentile below one second excluding image capture. Report observed results separately.

# 11. Hackathon walkthrough and delivery

## Demonstrate one urgent CBC

Use the [laptop and phone guide](https://github.com/maliksaadnaeem937/Aspire-Hackathon#laptop-and-phone-walkthrough) for the full sequence. The demo accounts share fictional data. Each browser signs in independently.

| Workstation | Action and expected result |
| --- | --- |
| Laptop, Admin | Open the hospital portal. Find Iris Sample by MRN DEMO-0001. Download the patient QR. Show the full name, DOB and current age. Keep the PNG visible after sign-out. |
| Laptop, Doctor | Place an urgent whole blood CBC for Iris. Note the exact ORD reference because other judges may have open orders for the same patient. |
| Phone, Collection | In Emergency Mode, scan the patient QR. Check the returned identity and select the new order. Confirm the simulated collection and open the print dialog. Note the SPC reference. |
| Laptop, Admin | Open the specimen by reference. Download the tube label. Check the name and age at collection. DOB must be absent. |
| Phone, Collection | Open the specimen and choose Verify & dispatch. Try PAT-000007 with Iris’s tube. Confirm that dispatch is blocked. Start over, reopen the specimen and use Iris’s QR with the same tube. Confirm dispatch. |
| Phone, Lab | In Reception select the expected arrival. Scan only the tube. Confirm receipt, start testing and mark it complete. |
| Laptop, Doctor | Find the original order and verify Completed. In the hospital portal, check that no specimen updates are waiting. |

## Deployment and next decisions

Local Docker Compose uses three services and two persistent volumes. The hosted demo runs both APIs and the exported web interface in one container. Render storage is temporary. Recreate fictional records and download new labels after a reset.

Before a pilot, review identifiers, exceptions, access, retention, printer dimensions and physical scans with RIC. Compare equivalent manual and QR tasks using fictional cases. Measure elapsed time, incorrect labels and blocked mismatches before making impact claims.
