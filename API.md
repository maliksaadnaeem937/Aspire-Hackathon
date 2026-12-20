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
| POST /emergency/lookup | Admin or Collection sends `value` (patient QR token, ID or MRN). Returns name, age in facility time, identifiers, pending orders and a session-bound two-minute check |
| POST /emergency/collect | Send `value`, `check`, `confirmed: true`, `kind`, `test` and either a pending `order` reference or `external: true`. Saves one collected tube atomically. An identical retry returns the same tube. Use the standard specimen export endpoint for printing |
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

Common errors include 401 for session expiry, 403 for permissions, 404 for unavailable records, 409 for conflicts, 422 for invalid fields and 503 for storage errors or an unavailable hospital service. A valid comparison with different linked patients returns a successful response with match false and no check. No scan changes specimen state.

The shared gateway authenticates staff and connects the two databases over HTTP. Each order describes a single specimen and accepts one registration. A second registration with a different retry key is refused. Status follows the linked specimen. Older specimens retain their original QR tokens and receive a historical order reference during schema migration.

## Label data and export behavior

Send the active numeric `code` ID and `action` of `Print` or `Download` to the authorized export route. The response is JSON. The browser fetches the active QR PNG and draws the readable fields around it. The audit event records the request only.

| Route | Fields used by the browser |
| --- | --- |
| `POST /patients/{id}/exports` | `ref`, `name`, `dob`, `age`, `mrn` and `code`. Age is calculated in completed years on the facility date at export. |
| `POST /specimens/{id}/exports` | `ref`, `name`, `age`, `mrn`, `accession`, `kind`, `test`, `collected`, `collector` and `code`. The renderer omits DOB even if the response includes it. |

Patient profiles include DOB and current age. Emergency lookup returns age and omits DOB. New specimen snapshots retain the collection age. For older specimens without a saved age, the API calculates it from DOB and collection time in the facility time zone. Reprinting does not allocate another specimen.

## Hospital integration

The portal calls `/api/v1/hospital/patients`, `/api/v1/hospital/patients/search`, `/api/v1/hospital/patients/{id}`, `/api/v1/hospital/orders` and `/api/v1/hospital/orders/{id}/cancel` using the methods in the table above. Original paths remain as compatibility aliases. The authenticated `GET /api/v1/hospital/status` retries pending lab updates and returns connection state, queue length and the first page of hospital orders.

Only the gateway calls the private FastAPI service at `HIS_URL`. Each JSON POST carries `x-his-key` and the paired dataset identifier in `x-source`. The browser never receives the service key.

| Private path | Purpose |
| --- | --- |
| /v1/bootstrap | Import existing patients, active tokens and orders once into an empty paired dataset |
| /v1/patients | Allocate a patient reference and wristband token |
| /v1/patients/lookup | Resolve a patient token, reference or permitted MRN and return current patient and order data |
| /v1/patients/search | Search the patient directory |
| /v1/patients/replace | Rotate an active wristband token using its version |
| /v1/orders | Issue an order with a unique request key |
| /v1/orders/cancel | Cancel a pending order for its ordering doctor |
| /v1/orders/search | Search orders with their latest acknowledged specimen status |
| /v1/lab | Match order details and update lab status by specimen ID and version |

The gateway commits the specimen and its queue entry together. Delivery retries send the latest state per specimen. SpecimenSafe retains the full transition history. An external order may survive a failed local collection as a pending order. Refresh the patient and reuse that order.
