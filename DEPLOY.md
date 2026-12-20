# Deploy SpecimenSafe to Render Free

This configuration runs the exported Next.js interface and two FastAPI processes in one Docker web service. Judges need only a browser. Use fictional information exclusively. No database service, disk, worker or paid plan is required.

## Publish from GitHub

1. Sign in to [Render](https://dashboard.render.com/) using GitHub. Choose a free workspace.
2. Click [Deploy SpecimenSafe](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fmaliksaadnaeem937%2FAspire-Hackathon). If needed, authorize the Render GitHub app for Aspire-Hackathon only.
3. Alternatively choose **New → Blueprint**, connect **maliksaadnaeem937/Aspire-Hackathon**, choose **main** and use the root **render.yaml**. Name the Blueprint **specimensafe-demo**.
4. Review the plan. You should see exactly one Docker web service on **Free**. If a paid plan appears, stop and recheck the Blueprint selection. Choose **Deploy Blueprint** or the equivalent confirmation in the deploy-button flow.
5. Wait for the service to show **Live**. Open its assigned HTTPS address from the service dashboard. Add **/health** to the address to check for a successful JSON response.
6. Open the service in a private browser window. Run the checks below before sharing the HTTPS URL with judges.

The [Blueprint](render.yaml) uses the [root Dockerfile](Dockerfile), health path /health and the port supplied by Render. Keep SECURE_COOKIE set to 1. The shared demo password matches the role buttons. Changing DEMO_PASSWORD requires typing the new value manually. Source changes do not automatically trigger a new service build. Choose **Manual Deploy → Deploy latest commit** on the web service to publish updates. Avoid redeploying during judging.

## Verify a new deployment

1. Open `/hospital`, sign in as Admin and check **Hospital API connected**. The public `/health` endpoint alone checks only the SpecimenSafe store.
2. Find an existing fictional patient, download a fresh patient QR and check the full name, DOB, current age and MRN. Use a new image after a reset.
3. Follow the [emergency demonstration](README.md#emergency-mode) as Doctor and Collection. Check the selected order and confirm the simulated collection. Verify the sticker shows age at collection and omits DOB. Compare the emergency print with the specimen download.
4. Complete dispatch and lab receipt. Check that the doctor sees **Completed** and the portal reports zero queued updates. Use **Retry sync** if needed. Keep service interruption tests on the isolated local stack.

## Judging tips

- Open the app a few minutes before the presentation. While a judge has the signed-in Dashboard or Reception visible, the browser fetches current data every five minutes. This pauses for hidden tabs and dialogs. Refresh requests do not extend the 15-minute staff session. There is no unattended ping job.
- Two FastAPI processes use separate temporary SQLite files. The hospital API listens only on loopback port 8001. The public process serves SpecimenSafe and the hospital portal at /hospital. No pairing is needed. Sign in on a second device using the same service URL and scan the first device’s label. Use only fictional data because anyone with the demo logins can see it.
- Run a single service instance. Keep separate role sessions on different devices or browser profiles. Refresh an open list to see another user's latest changes.
- Render Free can sleep after 15 minutes without incoming traffic. Waking may take about a minute. Sleep, restart or redeploy can erase the SQLite files, including edits and sessions. Reopen the app and sign in for a fresh seeded database. Earlier downloaded QR tokens may no longer work. Do not rely on periodic requests to preserve records.
- Keep the local Compose version as a persistent, offline presentation backup. Check the free workspace's remaining hours, bandwidth and build usage in the Render dashboard.

## Test the single-service image locally

Use a fresh container with port 3141 free. The following PowerShell commands keep the test bound to this laptop and only disable the secure cookie flag for local HTTP. The browser test requires Chrome, Node.js and the test dependencies in the README.

```powershell
docker build -t specimensafe-render .
docker run --rm -d --name specimensafe-preview -p 127.0.0.1:3141:10000 -e SECURE_COOKIE=0 -e DEMO_PASSWORD='DemoSafe!42' specimensafe-render
Invoke-RestMethod http://localhost:3141/health
node tests/render.cjs
docker stop specimensafe-preview
```

## Render references

See the [Deploy button instructions](https://render.com/docs/deploy-to-render), [Blueprint setup](https://render.com/docs/infrastructure-as-code), [health checks](https://render.com/docs/health-checks) and [free service limits](https://render.com/docs/free).
