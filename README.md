# SpecimenSafe

**[Open the live demo](https://specimensafe.onrender.com/)** · [Demo credentials](#demo-credentials) · [Try a mismatch](#try-a-mismatch) · [Run locally](#run-locally)

SpecimenSafe is a web app for labeling and tracking blood samples. After observing manual labeling at RIC, we built a prototype that lets staff retrieve a patient record, generate a distinct QR label for each specimen and check the two records before dispatch and lab receipt.

**For judges** — Open the demo, choose **Admin** and select **Sign in**. No installation or camera is required. The first visit after inactivity may take about a minute.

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
| Collection staff | `collection` | `DemoSafe!42` | Register, collect, verify and dispatch |
| Lab technician | `lab` | `DemoSafe!42` | Verify incoming specimens, receive or reject them and record testing progress |

> **Use fictional data only.** SpecimenSafe has no connection to RIC systems and has not been clinically validated. Each browser profile gets a separate, temporary workspace. Stay in the same browser when switching roles or reusing QR images. A server restart can reset the records and invalidate saved codes.

![SpecimenSafe dashboard showing the seven-day activity chart, work queue and recent specimens](docs/dashboard.png)

## Follow a sample from collection to the lab

1. **Register a patient.** Sign in as **Collection** and open **Register patient**. Enter a fictional name, date of birth and unique medical record number (MRN). Verify the details against a separate case card, then save and download the patient QR.
2. **Create the label.** Select **Add specimen**. Enter a unique accession number, specimen type and requested test. Register the specimen, then select **Confirm collection**. Check the time and collector before downloading the specimen label.
3. **Verify and dispatch.** Select **Verify & dispatch**. Upload the patient QR and specimen label separately. Check the displayed details and explicitly confirm dispatch. Scanning alone never moves a specimen to the next stage.
4. **Receive and complete.** Switch to **Lab** in the same browser. Open **Reception**, select the specimen and choose **Verify & receive**. Repeat the comparison, confirm receipt, then start and complete testing.
5. **Review the history.** Switch to **Admin** to inspect the timeline, audit log and reports. A hold blocks processing and label export until reviewed.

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

Open [SpecimenSafe on localhost](http://localhost:3140). The first startup creates eight fictional patients and 24 specimens. The local app binds to this computer only.

| Task | Command |
| --- | --- |
| Stop both services | `docker compose stop` |
| Start them again | `docker compose start` |
| Follow service logs | `docker compose logs -f` |

Local SQLite data persists in the `specimensafe_records` volume. Removing the volume erases those records.

## Architecture

| Component | Implementation |
| --- | --- |
| Interface | Next.js App Router, React, TypeScript, Tailwind CSS and Radix UI |
| QR workflow | Python qrcode and Pillow generate QR images. The browser assembles the labels and uses html5-qrcode to decode scans. |
| API | FastAPI handles role permissions, session cookies, identity checks and specimen transitions. |
| Storage | SQLite stores patient and specimen links, QR references, verification checks and audit events. |

Local Compose runs Next.js and FastAPI as separate services. The hosted demo serves an exported Next.js interface and FastAPI from one container.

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

The [test matrix](TEST_CASES.md) covers 17 API regression cases, the integration and performance suite, and four browser suites. The [hosted demo checks](tests/render.cjs) also verify workspace isolation, refresh and idle sign-out. Camera tests use synthetic video and print tests check the browser handoff. Physical devices and clinical workflows need separate validation.

## Project documentation

[Specification](SpecimenSafe.md) · [PDF](SpecimenSafe.pdf) · [Editable Word document](SpecimenSafe.docx) · [API reference](API.md) · [Test cases](TEST_CASES.md) · [Hosting guide](DEPLOY.md)
