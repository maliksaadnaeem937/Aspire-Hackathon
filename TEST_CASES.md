# SpecimenSafe acceptance tests

The automated suite uses fictional records and the isolated Compose configuration. Run it from the repository root after building both services. See [setup](README.md#run-the-tests). The suite fails on a failed assertion or a browser timeout. A fresh QA database starts with eight patients and 24 specimens.

The browser lifecycle test runs twice. The second pass starts at /hospital, uses Emergency Mode for collection, prints a sticker and verifies that the hospital sees the completed test after lab receipt.

The [outage test](tests/outage.cjs) stops the isolated hospital container, checks that a fresh patient lookup fails, records a hold in SpecimenSafe and verifies that one status update reaches the hospital after restart.

## API regression cases

Each numbered row maps to a separate method in [test_cases.py](backend/test_cases.py). Each method starts with an independent copy of the seed database.

| ID | Exercise | Expected result |
| --- | --- | --- |
| 01 | Register an existing name and birth date with a new MRN | Require explicit review, then return distinct records |
| 02 | Submit invalid or future birth dates and a blank name | Return 422 and keep the patient total unchanged |
| 03 | Reuse an MRN with changed case and padding | Return 409 |
| 04 | Scan a valid specimen, a wrong-type code and an unknown patient | Return the linked identity without changing status or version. Reject invalid lookups |
| 05 | Omit confirmation, change the patient or leave the test blank | Prevent registration and preserve the specimen count |
| 06 | Retry an identical save, change its payload and reuse the accession | Return the same ID on retry and reject conflicting requests |
| 07 | Supply collection before birth, in the future, without a time or offset, or without a collector | Return 422 and issue no QR |
| 08 | Interrupt the audit write during collection and retry | Roll back the first operation and issue one code on recovery. Verify the printed age reflects collection time |
| 09 | Match correctly, then mismatch and attempt dispatch with the earlier check | Block dispatch, log mismatch and keep Collected status |
| 10 | Expire a verification before dispatch | Require a fresh comparison |
| 11 | Receive the same specimen in two lab sessions simultaneously | One success, one conflict and one receipt event |
| 12 | Skip stages or omit rejection and cancellation reasons | Reject every invalid transition |
| 13 | Export held and completed labels | Deny export and PNG access |
| 14 | Interrupt QR rendering and replace a lost code | Allow rendering retry, preserve the specimen ID and reject obsolete exports |
| 15 | Attempt administrative actions as lab staff and expire sessions | Deny unauthorized actions and require sign-in after expiry |
| 16 | Fetch two pages, filter transit and supply a malformed day | Return distinct rows, matching totals and a date validation error |
| 17 | Save valid and invalid time zones. Download the patient label the day before a birthday and print on the birthday | DOB stays fixed, age increases by one and the audit distinguishes both requests |
| 18 | Place, retry and cancel orders. Attempt unauthorized creation, altered tests and duplicate registration | Only doctors order. Only an active order for the selected patient can be used once |
| 19 | Scan the wrong bedside patient and compare a tube with a different order after a successful check | Block collection and receipt, invalidate the earlier receipt check |
| 20 | Upgrade a temporary v1 database twice | Existing QR tokens and specimen IDs still resolve, and historical orders appear once |
| 21 | Emergency external request, patient mismatch, retry, dispatch and lab check | Reject a switched patient, save one urgent tube and match it at receipt |
| 22 | Emergency pending order | Preserve the ordering doctor and reject duplication, altered details and stale orders |
| 23 | Emergency access and rescan | Refuse doctor and lab access, reject specimen codes and invalidate a previous lookup |
| 24 | Change an isolated hospital patient record | Emergency lookup and the portal reflect the new name |
| 25 | Interrupt the hospital API, save a hold, then reconnect | Lookups fail closed and one queued status reaches the hospital |

## Integration suites

| Suite | Steps | Expected result |
| --- | --- | --- |
| [API workflow](backend/test_flow.py) | Create two specimens, submit concurrent retries, compare, cancel, dispatch, receive, hold, release and complete. Revoke a QR and disable a staff account | Preserve associations and audit history. Refuse duplicate writes and inactive sessions |
| [Lookup performance](backend/test_flow.py) | Make 100 in-process lookups over 1,000 seeded fictional records | Correct MRN for every lookup and p95 under one second |
| [QR and mobile layout](tests/browser.cjs) | Download and upload both PNGs, read a simulated video stream, compare a wrong pair then a correct pair, switch accounts at 390 px | Return the right records, stop tracks, block mismatch, accept the correct pair and show lab reception |
| [Lifecycle](tests/lifecycle.cjs) | Use independent Admin, Doctor, Collection and Lab contexts. Order, scan at bedside, dispatch, reject a mismatched order check and receive with a specimen QR alone | Complete the specimen and remove label export actions |
| [Administration](tests/admin.cjs) | Create and toggle a staff account, update facility, check audit and reports, simulate camera denial and print callback, upload JPEG and a two-code PNG | Reflect the changes, match patient preview DOB and age to the print image, recover via upload and reject ambiguous input |
| [Browser edge cases](tests/edge.cjs) | Try a missing ID, abort a lookup, recover, upload oversized input, switch simulated cameras, stop and navigate away | Clear stale results, allow retry, stop all tracks and retain keyboard focus visibility on the narrow dashboard |
| [Emergency Mode](tests/emergency.cjs) | Reject a specimen ID, upload Code 128, collect and reprint, then look up another MRN on mobile | Print the same sticker twice with full name and age but no DOB, then clear the first patient |

The [hosted preview suite](tests/render.cjs) checks cross-device QR lookup, independent sign-out, refresh and idle timeout on the [temporary Render build](DEPLOY.md#test-the-single-service-image-locally).

## Live demonstration evidence

On the hosted deployment of [d43d19c](https://github.com/maliksaadnaeem937/Aspire-Hackathon/commit/d43d19c), the fictional Malik Ali case showed DOB 1997-07-18 and age 29 on the patient QR. Uploading the downloaded PNG in Emergency Mode retrieved the matching record. The whole blood CBC sticker showed name and age without DOB. The patient print image matched its download. The specimen print, reprint and downloaded images also matched each other.

Repeat using a newly generated patient QR after a database reset. Compare age to the current facility date. Do not hard-code the historical age or generated IDs into a future test.

## Manual checks still required

| Environment | Procedure | Pass condition |
| --- | --- | --- |
| Android and iOS over trusted HTTPS | Allow and deny access, scan from a second screen and switch between real cameras | One lookup per scan. Camera stops on exit. Denial leaves upload available |
| Physical labels | Print a fictional label at the intended size and scan under normal lighting | Legible text and a code that retrieves the correct record |
| Accessibility | Zoom to 200%, use keyboard-only navigation through booking, collection and verification, then try a screen reader | Controls, identity fields, errors and status remain accessible |
| RIC review | Compare identifiers, workflow and label format with the hospital's approved requirements | Obtain institutional sign-off before considering use with real data |

Camera tests use synthetic video. The print test intercepts the browser handoff. No automated result establishes clinical safety.
