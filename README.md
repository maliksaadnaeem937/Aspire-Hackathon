# SpecimenSafe

**[Open the live SpecimenSafe demo](https://specimensafe.onrender.com/)** · [Demo credentials](#demo-credentials)

Judges can choose **Admin**, **Collection** or **Lab** and select **Sign in**. No installation is needed. The first visit after inactivity may take about a minute.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fmaliksaadnaeem937%2FAspire-Hackathon)

[Free Render deployment guide](DEPLOY.md) · Organizers deploy once and share the assigned HTTPS link. Judges can use a browser without Docker. Hosted data is temporary and isolated by browser.

SpecimenSafe is a browser-based hackathon prototype for registering patients, labeling blood samples and tracking specimens from collection to lab reception and completion. The team observed manual labeling at RIC. This prototype lets staff compare a patient QR with a specimen QR before dispatch and receipt.

**Use fictional records only.** A match confirms a database relationship. Staff still need to verify the person and the physical sample independently. The demo has no connection to RIC systems and has not been clinically validated.

![SpecimenSafe dashboard with fictional patient counts, specimen activity and work queues](docs/dashboard.png)

[Project specification](SpecimenSafe.md) · [PDF](SpecimenSafe.pdf) · [API](API.md) · [Test cases](TEST_CASES.md)

## Start and stop

Install Docker Desktop with Linux containers and a current Docker Compose release. Clone the repository, or skip the first two commands if you already have the project folder open.

```powershell
git clone https://github.com/maliksaadnaeem937/Aspire-Hackathon.git
cd Aspire-Hackathon
docker compose up -d --build
docker compose ps
```

Open [SpecimenSafe](http://localhost:3140). The first build downloads Node and Python packages. Subsequent starts can use `docker compose up -d`. Run `docker compose down` to stop. The named volume `specimensafe_records` keeps the SQLite database across restarts. Removing the volume erases all records.

## Demo credentials

Open [the local sign-in page](http://localhost:3140). Under **Try a demo account**, choose **Admin**, **Collection** or **Lab** to fill the username and password automatically. Select **Sign in**.

| Role | Username | Demo password | What to try |
| --- | --- | --- | --- |
| Administrator | `admin` | `DemoSafe!42` | Register patients, create specimens, manage accounts and review holds and reports |
| Collection staff | `collection` | `DemoSafe!42` | Register, collect, verify and dispatch |
| Lab technician | `lab` | `DemoSafe!42` | Verify incoming specimens, receive or reject them and record testing progress |

If you set `DEMO_PASSWORD` before the first startup, enter that password manually. The first startup seeds eight fictional people and 24 specimens. Local Compose binds to loopback only. For an online demonstration, use the dedicated Render configuration and fictional data only.

## Walkthrough

1. Sign in as **Collection**. Choose **Register patient**. Use a fictional name, a new MRN and birth date. Verify against your independent demo card and save. Download the patient QR image.
2. Choose **Add specimen**, enter a unique accession, type and requested test, confirm the patient and register the specimen. Choose **Confirm collection** and check the collector and collection time. Download the generated label.
3. Open **Scan QR**, select **Patient** or **Specimen** and choose **Upload**. Upload the matching image. Alternatively, type its PAT- or SPC- ID in Manual mode. Names, medical details and human-readable IDs appear on the demo label. The QR payload contains only a typed opaque reference.
4. Try **Verify** with an unrelated patient and your specimen. Expect a blocked mismatch with no state change. Start over with the correct patient and specimen. Check the details, then confirm dispatch. A match compares stored identifiers only.
5. Sign out using the sidebar. Sign in as **Lab**. In **Reception**, open the in-transit specimen, choose **Verify & receive** and provide both independent codes again. Confirm receipt, start testing and complete it. Use a different sample to try rejection.
6. Sign in as **Admin** to inspect the audit log and reports. A hold blocks movement and exports. Review holds in Specimens using the On hold filter. QR replacement revokes the prior token. Previously saved images cannot be recalled.

## Scanning and printing

On localhost, allow camera access after selecting Start scanning or use file upload. To scan a QR shown on the same device, save and upload its image. Use one clear QR per PNG or JPEG up to 5 MB. The browser decodes images locally. The API receives the reference. Optional print uses the browser print dialog. A print event means the dialog was requested.

The default Compose configuration is laptop-only. Phone access requires a separately configured trusted HTTPS endpoint, appropriate network restrictions and secure cookies. A phone's localhost points to the phone itself.

## Configuration and architecture

- Next.js App Router with React, TypeScript, Tailwind, Radix dialog and shadcn-style button variants. The Next server forwards /api requests to FastAPI on Docker's internal network.
- FastAPI, Argon2 passwords, short-lived sessions, SQLite and Python QR generation. See [API notes](API.md) and [design](SpecimenSafe.md).
- `DEMO_PASSWORD` overrides the seeded password on first startup only. The role buttons fill the documented default, so enter a custom password manually. `SECURE_COOKIE=1` is for HTTPS deployments. The container stores `DATABASE` at /data/specimens.db.
- The facility time zone defaults to Asia/Karachi and can be changed in Settings. Collection forms use the browser's local time, store UTC and display the facility time in history.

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

## Verification results

The local Docker run passed all 17 API regression cases, the integration and performance suite, and four Playwright browser suites. The 95th percentile was 26.4 ms for 100 in-process lookups across 1,000 fictional patients. This measurement excludes browser, camera and network time.

Chrome tests included a complete two-role specimen handoff, matching and mismatched records, PNG and JPEG lookup, camera permission denial, simulated camera switching and cleanup, print handoff, staff access changes, offline recovery and narrow-screen checks.

The [test matrix](TEST_CASES.md) lists individual expectations and outstanding manual checks. Camera tests use synthetic video. The print test intercepts the browser handoff. On browsers without native multi-code detection, the fallback checks image halves and can miss overlapping codes. Use one QR per image.
