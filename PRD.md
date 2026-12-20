# SpecimenSafe product requirements

Hackathon prototype, version 0.4

## Product decision

SpecimenSafe should stop a tube assigned to one patient from being dispatched under another patient’s identity. At lab reception, it should let a technician check the tube against the doctor’s order even when the patient is elsewhere.

The team observed manual blood sample labeling at RIC. Copying details by hand creates opportunities to mix up patients or tubes. The prototype reuses a registered identity and an order, then asks staff to verify the association at each handoff.

## Who uses the product

| Role | Decision the product must support |
| --- | --- |
| Administrator | Is this a new patient? Register or retrieve the patient, issue a QR label and review exceptions and history. |
| Doctor | What tests does this patient need? Place a routine or urgent order and follow its progress. |
| Collection staff | Does the patient match the selected order and labeled tube? Confirm collection and verify both codes before dispatch. |
| Lab technician | Is this the expected tube? Compare it with the order, accept or reject it and track testing through completion. |

## Scope and limits

The [live demo](https://specimensafe.onrender.com/) simulates one facility with fictional records. A laptop and phone can share the workflow through a browser. It requires no dedicated scanner, printer, installed app or device pairing.

A match confirms a stored association. The software cannot establish whose blood is physically inside a tube. Staff must check the person and sample independently. The demo has no RIC connection, clinical results, diagnostic interpretation or approval for patient care.

## Registration, orders and collection

The following requirements define the minimum workflow. Each step must preserve the link between the patient, the order and the individual specimen.

### R1. Establish one patient identity

An administrator or collector can find a patient by name, patient ID or medical record number (MRN). Registration requires a name, birth date and unique MRN. Preserve leading zeros, reject future dates and request review when a name and birth date already match.

Assign a PAT reference and a patient QR. Scanning retrieves the saved identity. An unknown code must leave the selection empty and must never create a patient.

### R2. Capture the doctor’s request

Only a doctor can place an order. Record the selected patient, specimen type, requested tests, routine or urgent priority, ordering account and time. Assign an ORD reference. Show pending orders first, with urgent requests ahead of routine requests.

One order covers one tube and may list several tests. A second tube requires a separate order. The ordering doctor can cancel a pending request with a reason. Once registered, the order follows the specimen’s status.

### R3. Register the expected tube

An administrator or collector selects a pending order for the confirmed patient and supplies a unique accession number. The server copies the ordered specimen type and tests. Reject a cancelled, already used or wrong-patient order. Issue an SPC reference and mark the specimen Registered.

### R4. Verify identity and issue the label

Before confirming collection, staff scan the patient QR or enter an independent patient ID. A mismatch blocks collection. Require identity confirmation, collector ID and a valid collection time before recording Collected and issuing the tube QR.

The downloadable label must show the demo warning, patient name, MRN, specimen ID, accession, type, tests, collector and collection time. Reprinting preserves the active code. Replacing a code revokes the previous one.

## Verification and laboratory handoff

### R5. Check the patient and tube before dispatch

Collection staff supply the patient reference first and the tube reference separately. FastAPI resolves both and compares the patient ID with the specimen’s stored patient link. The app must never fill in the expected patient from the scanned tube.

| What the system finds | Required outcome |
| --- | --- |
| Same patient and expected tube | Show both records. Require explicit confirmation to move a collected specimen to In transit. |
| Different patient | Show “Patient mismatch. Processing blocked.” Record the mismatch, clear prior approval and keep the current status. |
| Different tube for the same patient | When dispatch starts from a specific specimen, block substitution and ask for the selected tube. |
| Unreadable, revoked or unknown QR | Clear stale details. Offer a retry or independent manual lookup. A scan alone cannot change status. |

### R6. Receive against an independent order

The technician selects the expected arrival in Reception before scanning the tube. The screen shows the order reference, test and specimen type. The server checks the tube’s link to the selected order, patient, type and test. No patient QR is required at reception.

A discrepancy blocks receipt and requires another comparison. A match allows explicit receipt only for an unheld specimen in transit. The technician can then move it from Received at lab to Under testing and Completed. The doctor sees that status in Orders.

### R7. Handle exceptions and preserve history

Lab staff can reject an in-transit or received specimen with a reason. Administrators can cancel a registered or collected specimen. A hold blocks progress and label export until an administrator verifies the record and documents the release. Completed, cancelled and rejected records are final.

Keep actor, time, action, reference and relevant details in the audit log. The specimen timeline must show the sequence of decisions, including blocked comparisons.

## System requirements and acceptance

### R8. Share data across independent sessions

Next.js provides the desktop and mobile interface. FastAPI enforces roles and state changes against one SQLite file per server. Signing out on one device must leave other sessions active. Expire idle sessions after 15 minutes. Bind each successful verification to its session, purpose and record version for a single use within 120 seconds.

Decode camera frames and PNG or JPEG uploads locally. Accept one clear code per image up to 5 MB and 20 megapixels. Send only the reference for lookup. Support manual entry when camera access is unavailable. Use HTTPS for phone cameras.

Save each state change and its audit entry together. A repeated submission must not create another specimen. Reject stale updates and require staff to refresh.

### Release checks

| Test | Pass criterion |
| --- | --- |
| Two devices, four roles | Complete the [judge walkthrough](https://github.com/maliksaadnaeem937/Aspire-Hackathon#laptop-and-phone-walkthrough) with one patient, one order and one tube. The doctor sees Completed and the administrator can trace each handoff. |
| Wrong patient or order | Every deliberate mismatch in the [test matrix](https://github.com/maliksaadnaeem937/Aspire-Hackathon/blob/main/TEST_CASES.md) blocks the attempted transition. A correct retry succeeds. |
| Concurrent receipt | Two simultaneous receipt attempts produce exactly one recorded receipt. |
| Lookup speed | For 100 in-process lookups across 1,000 fictional patients, the 95th percentile stays below one second. This excludes network and server startup time. |

### Deployment limits and next decisions

Public demo accounts share all records. Use fictional data only. Render restarts can erase records and invalidate labels. Local Docker uses a persistent volume.

Before any pilot, agree on patient identifiers, emergency exceptions and label fields with RIC. Require named accounts, approved data access, tested backup and recovery, and validation on the intended devices. Measure errors against a baseline before claiming any reduction.
