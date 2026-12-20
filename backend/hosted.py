"""Serve the exported Next.js UI alongside the API in a single demo instance."""
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from main import app


@app.get("/hospital")
def hospital_page():
    return FileResponse("public/hospital.html")


@app.get("/scan-specimen")
def scan_page():
    return FileResponse("public/scan-specimen.html")


# API and health routes are registered before the static fallback.
app.mount("/", StaticFiles(directory="public", html=True), name="frontend")
