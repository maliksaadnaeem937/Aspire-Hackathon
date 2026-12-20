# SpecimenSafe product requirements

Version 1.1, hackathon prototype

## Emergency labeling at RIC

At Rawalpindi Institute of Cardiology (RIC), our team saw staff label blood tubes by hand even though emergency patients already had hospital barcodes. Copying a name or medical record number (MRN) takes time and introduces another opportunity to confuse two patients.

SpecimenSafe must let a collector scan an existing hospital barcode, check the patient’s name and age, select the requested test and print a tube sticker on one screen. The patient should not have to register again at the collection workstation.

## Who does what

| Role | Responsibility in the demonstration |
| --- | --- |
| Administrator | Find or register a fictional patient in the hospital portal, issue a wristband QR and review exceptions, staff access and audit history. |
| Doctor | Place a routine or urgent test order in the hospital portal and follow its progress through completion. |
| Collection staff | Confirm identity, record collection, print the sticker and compare the wristband with the tube before dispatch. |
| Lab technician | Verify an incoming tube against the expected order, accept or reject it and record testing progress. |

## What the prototype demonstrates

The [simulated hospital portal](https://specimensafe.onrender.com/hospital) stands in for the hospital’s existing system. [SpecimenSafe](https://specimensafe.onrender.com/) exchanges records with it through REST APIs. Browsers share the same deployment without device pairing. Use fictional data only.

The prototype has no connection to RIC and no approval for clinical use. It compares stored identifiers and cannot determine whose blood is in a tube. Staff must independently check the person and sample. The demo reports test status only. It produces no diagnostic results.

## Registration, orders and collection

### R1. Reuse the hospital identity

Hospital staff can find an existing patient by name, patient ID or MRN. For a new fictional record, an administrator or collector enters a name, birth date and unique MRN in the hospital portal. Preserve leading zeros, reject future dates and request review for a matching name and birth date. The wristband QR label shows the PAT reference, full name, MRN, DOB and current age in completed years. Recalculate age at export using the facility date.

### R2. Select the requested test

Only doctors place doctor orders. Save the patient, specimen type, tests, priority, doctor and time under an ORD reference. Show urgent pending orders first. Allow the ordering doctor to cancel a pending request with a reason. One order covers one tube and may list several tests.

Emergency Mode also accepts an urgent request made outside the application. Require the collector to confirm the request, test and specimen type. Record it as an external request and identify the staff member in the audit log. If a matching order is pending, use that order.

### R3. Collect and print in Emergency Mode

When an administrator or collector signs in at the main site, open Emergency Mode. Look up the scanned reference through the hospital API. Display the name, age in years, MRN, PAT reference and pending orders. Never create a patient from a failed lookup.

On the same screen, require the selected test and confirmation of identity, tube and simulated collection within two minutes. Record the signed-in collector and server time, generate an accession and SPC reference, mark the tube Collected and open the print dialog.

### R4. Preserve the standard collection workflow

An administrator or collector can instead supply a unique accession and register a tube against a pending order. Copy the ordered tests and specimen type. Reject wrong-patient, cancelled or used orders. Keep the tube Registered until staff independently scan or enter the patient ID, confirm identity and provide a valid collector and collection time.

Both paths issue a distinct specimen QR at collection. Show the demo warning, full name, age at collection, MRN, specimen ID, accession, type, tests, collector and collection time. Omit DOB on every tube sticker. Preserve the active code and collection age on reprint. Replacement revokes the old code.

## Verification and laboratory handoff

### R5. Check the patient and tube before dispatch

Collection staff supply the patient reference first and the tube reference separately. FastAPI resolves both and compares the patient ID with the specimen’s stored patient link. The app must never fill in the expected patient from the scanned tube.

| What the system finds | Required outcome |
| --- | --- |
| Same patient and expected tube | Show both records. Require explicit confirmation to move a collected specimen to In transit. |
| Different patient | Show “Patient mismatch. Processing blocked.” Record the mismatch, clear prior approval and keep the current status. |
| Different tube for the same patient | When dispatch starts from a specific specimen, block substitution and ask for the selected tube. |
| Unreadable, revoked or unknown QR | Clear stale details. Offer a retry or independent manual lookup. A scan alone cannot change status. |

Use HTTPS for camera access. Decode one clear code locally from camera frames or a PNG or JPEG up to 5 MB and 20 megapixels. Send only the reference for lookup. Offer manual entry when the camera is unavailable.

### R6. Receive against an independent order

The technician selects the expected arrival in Reception before scanning the tube. The screen shows the order reference, test and specimen type. The server checks the tube’s link to the selected order, patient, type and test. No patient QR is required at reception.

A discrepancy blocks receipt and requires another comparison. A match allows explicit receipt only for an unheld specimen in transit. The technician can then move it from Received at lab to Under testing and Completed. The doctor sees that status in Orders.

### R7. Handle exceptions and preserve history

Lab staff can reject an in-transit or received specimen with a reason. Administrators can cancel a registered or collected specimen. A hold blocks progress and label export until an administrator verifies the record and documents the release. Completed, cancelled and rejected records are final.

Keep actor, time, action, reference and relevant details in the audit log. The specimen timeline must show the sequence of decisions, including blocked comparisons.

## Hospital integration and recovery

### R8. Keep the two systems independent

Next.js provides two entry points with shared sign-in in the same browser. Doctors start in the hospital portal. Lab staff start on the dashboard. The gateway authenticates staff and calls the private hospital API over HTTP. Neither service opens the other service’s SQLite file.

| System | Records and responsibilities |
| --- | --- |
| Hospital API | Owns hospital.db, including patient demographics, wristband tokens, test orders and the latest acknowledged lab status. |
| SpecimenSafe API | Owns specimens.db, including staff sessions, specimens, checks, labels, audit events and queued updates. Local patient and order copies support specimen history. |

On first connection, import existing demo patients, active wristband codes and orders into the empty hospital database. Preserve references and reject an incorrectly paired dataset. Configure the hospital address and service key on the server. See the [API contract](https://github.com/maliksaadnaeem937/Aspire-Hackathon/blob/main/API.md).

### R9. Recover from interrupted handoffs

If the hospital cannot answer, block new patient lookups and orders. Do not approve a new collection from a cached identity. If an order was saved but collection failed, reopen the patient and check for a pending order before creating another request.

Commit each specimen change, audit entry and queued update together. Send the latest status to the hospital after saving. Retain unacknowledged updates and retry every 30 seconds or when staff select Retry sync. Show connection state and queue size in the portal. A late update must never overwrite newer progress. Keep the full timeline in SpecimenSafe.

### R10. Control access and prevent duplicate actions

Enforce roles on the server. Expire idle sessions after 15 minutes. Signing out on one device must leave other sessions active. Bind verification approvals to the session, purpose and record version for a single use within 120 seconds. Reject stale changes and make repeated submissions return the same specimen when the request is unchanged.

Local Docker uses two persistent volumes. Back up and restore them together. The Render demo runs both APIs in one container with temporary storage. A restart can erase records and invalidate previously downloaded labels.

## Release checks and pilot limits

### Demonstrate the emergency case

On a laptop, open the hospital portal as Admin. Download the patient QR for Iris Sample, MRN DEMO-0001. As Doctor, request an urgent whole blood CBC and note the new ORD reference. On a phone, open SpecimenSafe as Collection and scan the patient QR. Check the name, age and MRN, then select that exact order and choose Confirm & print sticker.

Use Open specimen to verify and dispatch the tube. First try the wrong patient, PAT-000007, then retry with Iris’s wristband and the same tube. As Lab, select the arrival in Reception, scan the specimen, confirm receipt and finish testing. As Doctor, check the original order.

### Acceptance criteria

| Test | Required outcome |
| --- | --- |
| Both workflows | Complete the emergency and standard paths with four roles. The hospital shows Completed for the correct tube and zero updates waiting. |
| Barcode inputs | Read patient QR and horizontal Code 128 containing a demo ID or MRN in Emergency Mode. Support camera, upload and manual fallback. |
| Label contents | Patient preview, print and download show DOB and current age. Both tube workflows show age at collection without DOB, including after a birthday. |
| Label recovery | Cancelling print leaves the tube Collected. Print again reproduces the sticker without creating another tube. |
| Incorrect identity | Block a wrong patient at dispatch and a wrong tube at receipt. Log each mismatch and allow a verified retry. |
| Concurrency | Two simultaneous receipt attempts produce one receipt. |
| Hospital outage | Block new lookups, save a hold locally and deliver the queued status once the hospital returns. |
| Lookup speed | For 100 in-process lookups across 1,000 fictional patients, the 95th percentile stays below one second, excluding network and startup time. |

### Evidence and limits

The [test matrix](https://github.com/maliksaadnaeem937/Aspire-Hackathon/blob/main/TEST_CASES.md) covers 25 API cases, five browser suites and outage recovery. Both paths reached Completed in the live [judge walkthrough](https://github.com/maliksaadnaeem937/Aspire-Hackathon#laptop-and-phone-walkthrough). Automated camera tests use simulated video. Print tests verify the browser handoff.

Before a pilot, agree with RIC on identifiers, access, label fields and emergency exceptions. Validate real barcodes, cameras, printers and recovery procedures. Use named accounts and measure labeling time and errors against a baseline before claiming improvement.
