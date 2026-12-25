# SpecimenSafe

![SpecimenSafe demonstration sign-in with fictional accounts](specimen.png)

Choose a demo role to populate the form. **Show password** temporarily reveals the sample password. Changing roles hides it again. Use fictional data only.


**[Watch the final demo (3:52)](https://cdn.jsdelivr.net/gh/maliksaadnaeem937/Aspire-Hackathon@707d59df0a0f67053a4cc61e7ad389548e9a6ca8/SpecimenSafe-Final.mp4)** · **[Download the PowerPoint (14 slides)](https://github.com/maliksaadnaeem937/Aspire-Hackathon/raw/refs/heads/main/docs/SpecimenSafe-Hackathon.pptx)** · **[Open SpecimenSafe](https://specimensafe.onrender.com/)**

[Download the final MP4](https://raw.githubusercontent.com/maliksaadnaeem937/Aspire-Hackathon/main/SpecimenSafe-Final.mp4) · [View the architecture diagram](#architecture)

**Scan the patient's existing hospital barcode, select the requested test and print a tube sticker on one screen.**

[Open the hospital portal](https://specimensafe.onrender.com/hospital) · [Demo credentials](#demo-credentials) · [Emergency Mode](#emergency-mode) · [Laptop and phone guide](#laptop-and-phone-walkthrough) · [Try a mismatch](#try-a-mismatch) · [Run locally](#run-locally)

## The problem we observed at RIC

At Rawalpindi Institute of Cardiology (RIC), our team saw staff label blood tubes by hand even though emergency patients already had hospital barcodes. When a patient is waiting for an urgent test, copying a name or medical record number (MRN) onto a tube takes time and creates another opportunity to mix up two patients.

**Why register someone again just to label a sample?** SpecimenSafe uses the barcode to look up the existing hospital record. The collector checks the person's details, selects the doctor's order and prints a sticker with a unique code for that tube. The goal is to reduce transcription work and catch mismatches before dispatch. We have not measured time savings or error rates at RIC.

### How the two systems work together

| At the hospital | What happens in the demo |
| --- | --- |
| A patient already has a wristband | The **simulated hospital portal** stores their record, issues the patient QR and records the doctor's test order. |
| The collector scans the wristband | **SpecimenSafe** asks the hospital API for the patient and pending orders. The collector sees the name, age and MRN without retyping them. |
| A tube needs a label | SpecimenSafe creates a separate specimen ID and printable QR sticker for the selected order. One patient can have multiple tubes, each with its own code. |
| The tube leaves for the lab | Staff scan the wristband and tube separately. A mismatch blocks dispatch and appears in the audit history. |
| The lab receives the tube | The technician compares the tube with the expected order. The doctor can follow testing progress in the hospital portal without the patient going to the lab. |

Each system has its own FastAPI service and SQLite database. They exchange records through [REST APIs](API.md). The hospital simulator stands in for RIC's system. **The demo has no access to real hospital records. Use fictional data only.**

## Emergency Mode

### Try the emergency case without registering a patient

Imagine **Iris Sample** arrives with a hospital wristband and a doctor requests an urgent complete blood count (CBC). Use a laptop as the hospital workstation and a phone as the collection workstation. The [role buttons](#demo-credentials) fill in the demo credentials. The first visit after inactivity may take a minute.

1. **Find the existing wristband.** On the laptop, open the [hospital portal](https://specimensafe.onrender.com/hospital) as **Admin**. Open **Patients**, search for `DEMO-0001` and select **Iris Sample**. Under **Patient QR**, choose **Download**. Open the PNG separately so it stays visible after sign-out.
2. **Request the test.** Sign out and choose **Doctor**. Select **New test order**, search for `DEMO-0001`, open Iris's profile and select **Place test order**. Choose **Urgent**, **Whole blood** and `CBC`. Select **Submit order** and note the new `ORD-` reference. Other judges may have orders for the same patient.
3. **Scan instead of retyping.** On the phone, open [SpecimenSafe](https://specimensafe.onrender.com/) as **Collection**. Emergency Mode opens automatically. Choose **Camera → Start scanning**, allow access and point at the laptop's patient QR. Alternatively, use **Upload** with the PNG or **Manual** with `DEMO-0001`.
4. **Check the record.** Confirm the screen shows Iris Sample, her age, `PAT-000001` and MRN `DEMO-0001`. Under **Test request**, select the CBC order with your exact `ORD-` reference. If the details differ, choose **Start over**.
5. **Generate the tube sticker.** Within two minutes of lookup, tick the simulated collection confirmation and select **Confirm & print sticker**. Choose a label printer or cancel the dialog to demo without hardware. The tube stays **Collected** either way. Note the new `SPC-` ID. **Print again** reuses the same tube.
6. **Follow the tube to the lab.** Tap **Open specimen**. [Display both labels on the laptop](#6-prepare-both-labels-on-the-laptop). For this Iris case, use **`PAT-000007` (Zara Sample)** as the deliberately wrong patient in step 7. Then use Iris's QR and the new tube QR for steps 8–12. The doctor should see **Completed** against the original order after the lab finishes.

<img src="docs/emergency-mode.png" width="320" alt="Emergency Mode on a phone showing a fictional patient's name and age, the selected urgent CBC order and the Confirm and print sticker button">

*A separate fictional case from our live walkthrough. Your order and specimen IDs will differ.*

**Other ways to try the demo**

- **One device** — Use the same browser, switch roles and enter the MRN manually. Emergency Mode also accepts a horizontal Code 128 barcode containing the demo patient ID or MRN.
- **Request made outside the app** — Choose **External request · Urgent** only for a simulated external request. Enter the requested test and specimen type. If a matching doctor order already exists, select it instead.
- **Start with a new fictional patient** — Follow the [full laptop and phone walkthrough](#laptop-and-phone-walkthrough). Registration there simulates the hospital issuing the original wristband.
- **Only a minute to spare** — Try the [mismatch check](#try-a-mismatch) without creating any records.

If a save times out, check specimen history before starting over. Choose **Next patient** to clear the screen when finished.

## What appears on each label

| Label | Human-readable information | When age is calculated |
| --- | --- | --- |
| Patient wristband | Full name, patient ID, DOB, age and MRN | At preview or export, using the facility date |
| Tube sticker | Full name, age, MRN, specimen ID, accession, specimen type, test, collection time and collector. DOB is omitted. | At collection, so reprints retain the original age |

**Example from the live demo.** Malik Ali’s wristband showed DOB `1997-07-18` and age 29. The CBC tube showed Malik Ali and age 29 without DOB. The patient PNG opened the correct record in Emergency Mode. Both labels matched their respective browser print images.

To repeat the check, open a fictional patient and compare **Patient QR → Download** with **Print**. Generate a sticker in Emergency Mode. Compare **Print again** with **Open specimen → Download**. An existing PNG stays unchanged. Generate a new wristband image to see an updated age.

## Try a mismatch

Use the fictional records already in the demo. This check takes about a minute and leaves the specimen status unchanged.

1. Open **Verify** in the sidebar. Choose **Manual**, enter the patient ID below and select **Find patient**.
2. Choose **Manual** again, enter the specimen ID and select **Find specimen**.
3. Select **Start over** and repeat with the second patient. Keep the specimen ID the same.

| Attempt | Patient ID | Specimen ID | Expected result |
| --- | --- | --- | --- |
| 1. Iris Sample | `PAT-000001` | `SPC-000023` | **Patient mismatch.** Processing is blocked. |
| 2. Zara Sample | `PAT-000007` | `SPC-000023` | **Records match.** The specimen belongs to Zara’s record. |

Open **Audit log** to see both comparisons. A match confirms the stored association only. Staff must still verify the person and the physical sample independently.

## Demo credentials

The role buttons fill in the credentials automatically. Sign out from the sidebar to try another role.

| Role | Username | Demo password | What to try |
| --- | --- | --- | --- |
| Administrator | `admin` | `DemoSafe!42` | Register patients, create specimens, manage accounts and review holds and reports |
| Doctor | `doctor` | `DemoSafe!42` | Place routine or urgent orders and track their progress |
| Collection staff | `collection` | `DemoSafe!42` | Register, collect, verify and dispatch |
| Lab technician | `lab` | `DemoSafe!42` | Verify incoming specimens, receive or reject them and record testing progress |

> **Use fictional data only.** SpecimenSafe has no connection to RIC systems and has not been clinically validated. Everyone signed in to the same server can see and change shared demo records according to their role. The public credentials allow anyone to sign in. Never enter personal or clinical information.

## Laptop and phone walkthrough

Open [SpecimenSafe](https://specimensafe.onrender.com/) on both devices. Each browser signs in separately. The two portals share sign-in within a browser and exchange records through APIs. No pairing or shared Wi-Fi is needed. On a phone, tap **☰** to open the sidebar.

| Device | Roles in order | What you'll do |
| --- | --- | --- |
| Laptop | Admin → Doctor → Admin → Doctor → Admin | Register the patient, order a test, display both labels and review the outcome |
| Phone | Collection → Lab | Scan the labels, dispatch the specimen, receive it and finish testing |

**Before you start**, pick a unique suffix such as `98765` and use it throughout the walkthrough. Other judges share this database. If an ID is already taken, choose a different suffix. Keep the patient, order and specimen IDs the app generates so you can find your records again.

### 1. Register a patient on the laptop

Sign in as **Admin** and select **Hospital portal → Register patient**. Use the following fictional case as your reference.

| Field | Example |
| --- | --- |
| Full name | Ahmed Demo 98765 |
| Date of birth | 2002-05-15 |
| Medical record number (MRN) | `DEMO-98765` |

Check the details, tick the confirmation box and select **Confirm**. The **Patient QR** preview should show the full name, `PAT-` ID, DOB, current age and MRN. Select **Download** and open the PNG in a separate window. It represents the patient's wristband.

### 2. Place a doctor order on the laptop

1. Sign out and sign in as **Doctor**. Select **New test order**.
2. Find the patient by MRN, open the profile and choose **Place test order**.
3. Set priority to **Urgent**, specimen type to **Whole blood** and requested test to `CBC`. Select **Submit order**.
4. Open **Orders** and find your `ORD-` reference. The order should be **Pending**. Use one order per tube.

### 3. Identify the patient with the phone

1. Display the patient PNG on the laptop. Enlarge it until the whole QR and its white border are visible.
2. Sign in on the phone as **Collection**. Open **Scan QR → Camera → Start scanning** and allow camera access.
3. Point the phone at the laptop. Compare the displayed name, MRN and birth date with your fictional case. Select **Open patient** and find the pending CBC order.

If the camera is unavailable, use **Manual** with the printed ID or **Upload** with the saved PNG. You can also find the order through **Orders → Open patient**.

**Emergency shortcut** — To try the integrated workflow, open **Emergency Mode**, scan the patient QR and select the pending CBC order. Confirm the simulated collection and choose **Confirm & print sticker**. Open the specimen and continue at step 6. The standard workflow below remains available.

### 4. Register the tube on the phone

On the patient profile, select **Add specimen**. Choose your CBC order, enter a unique accession such as `ACC-98765`, confirm the details and tap **Register specimen**. The test and specimen type come from the order. Note the new `SPC-` ID and check that the status is **Registered**.

### 5. Confirm collection on the phone

Tap **Confirm collection** and scan the patient QR again. This second check verifies the patient for the selected tube. Compare the identifiers before simulating collection. Review the collector ID and collection time, tick the checkbox and tap **Confirm & generate label**.

The status should change to **Collected**. A new **Specimen label** identifies this tube. Keep the specimen page open on your phone.

### 6. Prepare both labels on the laptop

Switch from **Doctor** to **Admin**. Open **Specimens**, search for your exact `SPC-` ID and open the record. Select **Download** and open the specimen PNG beside the patient PNG. Show only one QR to the camera at a time.

| Label | Represents | When to scan |
| --- | --- | --- |
| `PAT-` | Patient wristband | Identification, bedside check and dispatch |
| `SPC-` | Blood tube | Dispatch and lab reception |

### 7. Test a mismatch before dispatch

On the phone, select **Verify & dispatch**. For a deliberate mismatch, choose **Manual** and enter a different patient's ID. Use `PAT-000001` (Iris Sample) for Ahmed's tube or `PAT-000007` (Zara Sample) for Iris's tube. Tap **Find patient**, then scan **your new specimen QR** from the laptop.

You should see **Patient mismatch. Processing blocked.** There should be no dispatch confirmation. The specimen should remain **Collected**. Select **Start over**, then reopen your specimen through **Specimens** and choose **Verify & dispatch** again.

### 8. Verify the correct pair and dispatch

Scan your new **patient QR first**, then your **specimen QR**. When **Records match** appears, check both identifiers independently, tick the checkbox and tap **Confirm dispatch**. The status should change to **In transit**.

### 9. Receive the tube on the phone

1. Sign out of **Collection** and sign in as **Lab**.
2. Open **Reception**, select your incoming `SPC-` record and tap **Verify & receive**.
3. Check the expected order reference, test and specimen type. Scan **only the specimen QR** from the laptop. The patient does not need to be present.
4. When **Order matches** appears, compare the label with the order, tick the checkbox and tap **Confirm receipt**. The status should become **Received at lab**.

### 10. Complete lab testing on the phone

Select **Start testing** and check for **Under testing**. Select **Complete testing** and check for **Completed** and **Final record**. The demo tracks testing progress. It does not generate clinical results.

### 11. Check the outcome as Doctor on the laptop

Switch to **Doctor**, open **Orders**, search for your `SPC-` ID and select **Search**. The original CBC order should now show **Completed**. Refresh any list that was already open on another device.

### 12. Review the audit trail as Admin on the laptop

Switch to **Admin**. Open **Audit log** to find the order, blocked mismatch and successful checks. Open your specimen under **Specimens** to review its history, then check **Reports** for facility-wide activity.

#### Judge checklist

- [ ] A laptop registration opened on the phone without pairing.
- [ ] The doctor's urgent CBC order appeared for Collection.
- [ ] The wristband shows DOB and current age. The tube has its own QR and shows age at collection without DOB.
- [ ] A wrong patient blocked dispatch and the correct pair allowed it.
- [ ] Lab staff received the tube using only the specimen QR and expected order.
- [ ] The doctor saw **Completed** and the administrator could review the history.

> **If a QR stops working**, check that both devices are using the same live site and the latest label. Render uses temporary storage. A restart or redeploy can erase records and invalidate old labels. If your record is gone, start again with fresh fictional data.

![SpecimenSafe dashboard showing the seven-day activity chart, work queue and recent specimens](docs/dashboard.png)

### Scanning and printing

- **Camera** uses the browser’s camera permission. Use the live HTTPS site on a phone or localhost on a laptop.
- **Upload** works on a single device. Choose one clear QR per PNG or JPEG up to 5 MB. The browser decodes it locally and sends only the reference to the API.
- **Manual** accepts the patient or specimen ID printed on the label.
- **Print** opens the browser print dialog. The audit log records the request. It cannot confirm that a printer produced the label.

QR codes contain an opaque reference. The surrounding label can display identifying details. Replacing a code revokes its token, but previously downloaded images remain on the device.

## Run locally

Install Git and Docker Desktop with Linux containers and Docker Compose. From an existing checkout, skip the first two commands.

```powershell
git clone https://github.com/maliksaadnaeem937/Aspire-Hackathon.git
cd Aspire-Hackathon
docker compose up -d --build
docker compose ps
```

Open [SpecimenSafe on localhost](http://localhost:3140). The first startup creates eight fictional patients and 24 specimens. The default local address is accessible only on this computer. For a trusted demo network, set `SPECIMENSAFE_BIND` to the host's private LAN address before starting Compose. Other devices can open that address on port 3140 for image upload. Use trusted HTTPS for camera access and to protect sign-ins. Avoid exposing the demo to an untrusted network.

| Task | Command |
| --- | --- |
| Stop all services | `docker compose stop` |
| Start them again | `docker compose start` |
| Follow service logs | `docker compose logs -f` |

Open the [hospital portal](http://localhost:3140/hospital) to register patients, place orders or review lab updates. Local data persists in the paired `specimensafe_records` and `specimensafe_hospital_records` volumes. Back up and restore them together.

## Architecture

[![The web app connects to the SpecimenSafe API, which exchanges patient records, orders and status updates with the simulated hospital API. Each service has its own SQLite database.](SpecimenSafe-Architecture.png)](SpecimenSafe-Architecture.png)

| Component | Implementation |
| --- | --- |
| Interface | Next.js App Router, React, TypeScript, Tailwind CSS and Radix UI |
| QR workflow | Python qrcode and Pillow generate QR images. The browser assembles the labels and uses ZXing to decode scans. |
| Hospital API | The private FastAPI service owns patient demographics, wristband tokens, orders and a copy of the latest lab status in hospital.db. |
| SpecimenSafe API | FastAPI handles staff sessions, permissions, collection, printing, verification, holds, dispatch, lab testing and audit history in specimens.db. |
| Integration | The gateway calls the hospital API over HTTP. Local patient and order copies support specimen joins and previous labels. The two services never open each other's database. |

Compose runs Next.js, SpecimenSafe and the simulated hospital as three services. The Render image runs both APIs in one container and serves the exported Next.js pages. Set `HIS_URL` on the API service to use another compatible simulator. Both services must use the same `HIS_KEY`. The Compose default is for isolated fictional demos only.

On first connection the gateway imports existing demo records and wristbands into the empty hospital database. New patient scans require a live hospital lookup. When the hospital is unavailable, saved specimen changes stay in a durable queue. The gateway retries every 30 seconds and on **Hospital portal → Retry sync**. The portal reports the queue size. Older updates cannot overwrite a newer status.

For local setup, `DEMO_PASSWORD` sets the initial account password when the database is created. Enter a custom password manually because the role buttons use the default. Collection times are entered in browser-local time, stored in UTC and shown in the facility time zone, initially `Asia/Karachi`.

## Run the tests

Build the Docker images as shown above. For the full suite, install Node.js 22 or later and Google Chrome. Leave port 3141 free. In the repository root run the following commands.

```powershell
npm ci --prefix tests
npm test --prefix tests
```

The runner uses the local Compose images, creates temporary SQLite databases, runs the API and browser tests, then stops the test stack. The regular demo on port 3140 keeps its own data. Screenshots and generated fictional labels are saved under the ignored test-results directory. Rebuild changed images with `docker compose build` before a rerun.

To run only the backend tests without Node.js or Chrome, use these commands.

```powershell
docker compose run --rm --no-deps api python test_cases.py
docker compose run --rm --no-deps api python test_flow.py
```

The [test matrix](TEST_CASES.md) covers 25 API regression cases, the integration and performance suite, and five browser suites and a hospital outage test. The [hosted demo checks](tests/render.cjs) also verify cross-browser sharing and independent sign-out, refresh and idle sign-out. Camera tests use synthetic video and print tests check the browser handoff. Physical devices and clinical workflows need separate validation.

## Project documentation

[Product requirements v1.1](PRD.md) · [PRD as PDF](SpecimenSafe-PRD.pdf) · [Editable PRD in Word](SpecimenSafe-PRD.docx)

[Technical specification v1.1](SpecimenSafe.md) · [PDF](SpecimenSafe.pdf) · [Editable Word document](SpecimenSafe.docx) · [API reference](API.md) · [Test cases](TEST_CASES.md) · [Hosting guide](DEPLOY.md)
