import tempfile, os, concurrent.futures
import time, sqlite3
from unittest.mock import patch
from fastapi.testclient import TestClient

tmp = tempfile.TemporaryDirectory()
os.environ.update(
    DATABASE=tmp.name + "/test.db", DEMO_PASSWORD="Testing!123", SECURE_COOKIE="0"
)
from main import app, V, connect, issue, stamp
from test_his import isolate
import integration
hospital = isolate(os.environ["DATABASE"])


def login(name):
    c = TestClient(
        app, base_url="http://testserver" + V, headers={"x-specimensafe": "1"}
    )
    assert (
        c.post(
            "/sessions", json=dict(username=name, password="Testing!123")
        ).status_code
        == 200
    )
    return c


def ok(r):
    assert r.is_success, (r.url, r.text)
    return r.json()


a, c, l, doc = map(login, ["admin", "collection", "lab", "doctor"])
patient = dict(name="Mira Example", dob="1994-03-08", mrn="0042")
assert l.post("/patients", json=patient).status_code == 403
p = ok(a.post("/patients", json=patient))
assert a.post("/patients", json=patient).status_code == 409
assert ok(c.post("/scan", json=dict(kind="patient", value=p["ref"])))["mrn"] == "0042"
assert a.get(f"/codes/{p['code']}/png").content.startswith(b"\x89PNG")


def check(client, target, sp, patient=p["ref"]):
    return ok(
        client.post(
            "/checks",
            json=dict(purpose=target, confirmed=True, patient=patient, specimen=sp),
        )
    )


def new(i):
    order = ok(doc.post("/orders", json=dict(patient=p["ref"], kind="Serum",
                        test="Glucose", priority="Routine", retry=str(i))))
    data = dict(
        order=order["ref"],
        patient=p["ref"],
        check=check(c, "Register", "")["check"],
        retry=str(i),
        kind="Serum",
        test="Glucose",
        accession="ACC-" + str(i),
    )
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        x, y = list(pool.map(lambda _: ok(c.post("/specimens", json=data)), range(2)))
    assert x == y
    return x


s, t = new(107), new(108)
assert s["ref"] != t["ref"]


def change(client, s, status, **values):
    return ok(
        client.post(
            f"/specimens/{s['id']}/transitions",
            json=dict(
                status=status, version=s["version"], retry=status + s["ref"], **values
            ),
        )
    )


t = change(a, t, "Cancelled", reason="Correction")
s = change(a, s, "Collected", patient=p["ref"], confirmed=True, collector="C-01", collected="2026-01-15T09:25:00Z")
url = f"/specimens/{s['id']}"
assert not check(c, "In transit", s["ref"], "PAT-000001")["match"]
assert (
    c.post(
        url + "/transitions",
        json=dict(status="In transit", version=2, check="expired", retry="x"),
    ).status_code
    == 409
)
s = change(c, s, "In transit", check=check(c, "In transit", s["ref"])["check"])
s = change(
    l, s, "Received at lab", check=ok(l.post("/checks", json=dict(purpose="Received at lab", order=s["order_ref"], specimen=s["ref"])))["check"]
)
s = ok(l.post(url + "/holds", json=dict(version=s["version"], reason="Review")))
assert a.get(f"/codes/{s['code']}/png").status_code == 409
s = ok(
    a.post(
        url + "/holds",
        json=dict(
            version=s["version"],
            reason="Resolved",
            check=check(a, "Release", s["ref"])["check"],
        ),
    )
)
s = change(l, s, "Under testing")
s = change(l, s, "Completed")
assert ok(l.get(url))["status"] == "Completed"
assert ok(a.get("/reports/summary"))["patients"] == 9
assert ok(a.get("/events"))["total"] > 10
with patch("main.event", side_effect=sqlite3.OperationalError("test failure")):
    assert a.post("/patients", json=dict(name="Rollback",mrn="0005",dob="1990-01-01")).status_code == 503
assert ok(a.post("/patients/search",json={"q":"Rollback"}))["total"] == 0
assert a.get(f"/codes/{s['code']}/png").status_code == 409
other = ok(l.get("/specimens/4"))
assert change(l,other,"Rejected",reason="Simulated review")["status"]=="Rejected"
with connect() as db:
    old = db.execute("select token from codes where id=?", (p["code"],)).fetchone()[0]
renewed=ok(a.post(f"/codes/{p['code']}/replace",json={"reason":"Lost card"}))
assert renewed["code"] != p["code"]
assert a.post("/scan",json={"kind":"patient","value":old}).status_code==404
assert a.post("/scan",json={"kind":"specimen","value":p["ref"]}).status_code==404
assert a.get(f"/codes/{p['code']}/png").status_code == 404
with connect() as db:
    for i in range(10,1001):
        p = integration.call(db, "patients", mrn=f"perf-{i}", name="Load Test", dob="1990-01-01", creator="test")
        integration.cache_patient(db, p)
times=[]
for i in range(1,101):
    start=time.perf_counter()
    result=ok(c.post("/scan",json={"kind":"patient","value":f"PAT-{10*i:06}"}))
    assert result["mrn"] == f"perf-{10*i}"
    times.append(1000*(time.perf_counter()-start))
print(f"100 lookups on 1,000 records, in-process p95 {sorted(times)[94]:.1f} ms")
assert sorted(times)[94]<1000
assert l.get("/staff").status_code == 403
ok(a.post("/staff",json={"id":ok(c.get("/me"))["id"]}))
assert c.get("/me").status_code == 401
ok(l.delete("/sessions/current"))
assert l.get("/me").status_code == 401
print(
    "PASS: registration, roles, QR, retries, comparison, lifecycle, holds, reports and sessions"
)
