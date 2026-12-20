# Deploy SpecimenSafe to Render Free

This configuration runs the exported Next.js interface and FastAPI in one Docker web service. Judges need only a browser. Use fictional information exclusively. No database service, disk, worker or paid plan is required.

## Publish from GitHub

1. Sign in to [Render](https://dashboard.render.com/) using GitHub. Choose a free workspace.
2. Click [Deploy SpecimenSafe](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fmaliksaadnaeem937%2FAspire-Hackathon). If needed, authorize the Render GitHub app for Aspire-Hackathon only.
3. Alternatively choose **New → Blueprint**, connect **maliksaadnaeem937/Aspire-Hackathon**, choose **main** and use the root **render.yaml**. Name the Blueprint **specimensafe-demo**.
4. Review the plan. You should see exactly one Docker web service on **Free**. If a paid plan appears, stop and recheck the Blueprint selection. Choose **Deploy Blueprint** or the equivalent confirmation in the deploy-button flow.
5. Wait for the service to show **Live**. Open its assigned HTTPS address from the service dashboard. Add **/health** to the address to check for a successful JSON response.
6. Open the service in a private browser window. Sign in as Collection, create a fictional patient, generate a sample label and upload it to Scan QR. Share the service's HTTPS URL with the judges. The Render setup link is for the organizer only.

The [Blueprint](render.yaml) uses the [root Dockerfile](Dockerfile), health path /health and the port supplied by Render. Keep SECURE_COOKIE set to 1. The shared demo password matches the role buttons. Changing DEMO_PASSWORD requires typing the new value manually. Source changes do not automatically trigger a new service build. Choose **Manual Deploy → Deploy latest commit** on the web service to publish updates. Avoid redeploying during judging.

## Judging tips

- Open the app a few minutes before the presentation. While a judge has the signed-in Dashboard or Reception visible, the browser fetches current data every five minutes. This pauses for hidden tabs and dialogs. Refresh requests do not extend the 15-minute staff session. There is no unattended ping job.
- Each browser profile has an independent SQLite copy with eight patients and 24 specimens. Use the same browser to sign out and switch roles. Different browsers or private windows will not see each other's edits. For a phone demo, create and upload the QR on the same phone. A new browser profile starts fresh.
- The QR represents a record in the current demo. Use an image saved from that same workspace. Do not use real hospital codes. On a single device, upload the saved image instead of pointing a camera at its own screen.
- Workspace cookies are browser-session cookies. Hosted workspaces expire after six hours without database activity or when the host loses its temporary files. The demo allows up to 128 simultaneous workspaces. A new login creates a fresh copy if the previous workspace has expired.
- Render Free can sleep after 15 minutes without incoming traffic. Waking may take about a minute. Sleep, restart or redeploy can erase the SQLite files, including edits and sessions. Reopen the app and sign in for a fresh seeded workspace. Earlier downloaded QR tokens may no longer work. Do not rely on periodic requests to preserve records.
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
