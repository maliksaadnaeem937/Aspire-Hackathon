"""Use a separate temporary hospital file per test, with the real FastAPI routes."""
import os
from fastapi.testclient import TestClient
import integration
from hospital import build_app


def isolate(database):
    os.environ.update(HIS_KEY="isolated-test", HIS_URL="http://hospital.test")
    client = TestClient(build_app(database + ".hospital"))
    integration.transport = lambda url: client
    return client
