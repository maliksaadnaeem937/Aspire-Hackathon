# SpecimenSafe API

Use the same origin as the UI with prefix `/api/v1`. JSON requests use Content-Type application/json and the custom header `x-specimensafe: 1` on writes. Keep the HTTP-only session cookie from sign-in. All record routes require a staff session. This is the implemented demo contract.

| Method and path | Input or result |
| --- | --- |
| POST /sessions | username and password. Returns role and sets cookie |
| GET /me | Current staff and facility |
| DELETE /sessions/current | Revoke current session |
| POST /patients | name, mrn, dob in YYYY-MM-DD and reviewed after a same-name warning |
| POST /patients/search?page=1 | q for name, exact MRN or ID |
| GET /patients/{id}?page=1 | Profile, pending orders and specimen history |
| POST /orders | Doctor submits patient reference, kind, test, priority (Routine or Urgent) and retry key. Returns an ORD reference |
| GET /orders | Optional q, pending and page. Returns patient and test details plus current specimen status |
| POST /orders/{id}/cancel | Ordering doctor gives a reason before registration |
| POST /scan | kind patient or specimen and value from QR or typed reference |
| POST /checks | patient, specimen and purpose. Purposes include Compare, In transit and Release. For Received at lab, send the expected order reference and scanned specimen instead of patient. For patient-only registration use Register and confirmed true. A match returns check, bound to session and purpose for 120 seconds |
| POST /specimens | patient reference, pending order reference in `order`, accession, check and retry. The server copies kind and test from the order |
| GET /specimens | page, q for exact reference, status and day in facility time |
| GET /specimens/{id} | Current state, linked identity and history |
| POST /specimens/{id}/transitions | status, version, retry. Include patient reference or QR, confirmed true, collector and collected ISO time for collection, check for dispatch or receipt, reason for rejection or cancellation |
| POST /specimens/{id}/holds | version and reason. Release also requires an administrator and a fresh check |
| GET /codes/{id}/png | Authorized code image using the code ID on the returned record |
| POST /codes/{id}/replace | Administrator supplies reason |
| POST /patients/{id}/exports or /specimens/{id}/exports | code ID and action Download or Print |
| GET /reports/summary | Aggregate activity and current counts |
| GET /events?page=1 | Administrator audit log |
| GET or POST /staff | List, create with name, username, role and password, or toggle access using id |
| POST /facility | name and zone for an administrator |

Use numeric internal IDs in path parameters. A PAT- or SPC- reference is used for manual lookup. Use one random retry key per logical registration or transition and retain it on network retry. Reusing a key with altered data returns a conflict. Lists return items and total with ten rows per page.

Common errors include 401 for session expiry, 403 for permissions, 404 for unavailable records, 409 for conflicts, 422 for invalid fields and 503 for storage errors. A valid comparison with different linked patients returns a successful response with match false and no check. No scan changes specimen state.

All signed-in clients on the same server share one SQLite database with separate staff sessions. Each order describes a single specimen and accepts one registration. A second registration with a different retry key is refused. Status follows the linked specimen. Older specimens retain their original QR tokens and receive a historical order reference during schema migration.
