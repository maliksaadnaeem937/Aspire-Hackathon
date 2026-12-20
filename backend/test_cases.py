"""Independent API acceptance cases. Run as a separate process in the API image."""
import concurrent.futures
import os
import shutil
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

temp = tempfile.TemporaryDirectory()
template = os.path.join(temp.name, "seed.db")
os.environ.update(DATABASE=template, DEMO_PASSWORD="QA-only-123!", SECURE_COOKIE="0")
import main
from test_his import isolate


class SpecimenCases(unittest.TestCase):
    def setUp(self):
        main.DB = os.path.join(temp.name, self._testMethodName + ".db")
        shutil.copyfile(template, main.DB)
        self.addCleanup(isolate(main.DB).close)
        self.admin = self.login("admin")

    def login(self, name):
        client = TestClient(main.app, base_url="http://testserver/api/v1",
                            headers={"x-specimensafe": "1"})
        self.addCleanup(client.close)
        response = client.post("/sessions", json={
            "username": name, "password": os.environ["DEMO_PASSWORD"]})
        self.assertEqual(response.status_code, 200)
        return client

    def get(self, path):
        result = self.admin.get(path)
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def post(self, path, expected=200, client=None, **body):
        result = (client or self.admin).post(path, json=body)
        self.assertEqual(result.status_code, expected, result.text)
        return result.json()

    def check(self, client, target="In transit", patient=3, specimen=3):
        if target == "Received at lab":
            return self.post("/checks", client=client, purpose=target,
                             order=f"HIST-{specimen:06}", specimen=f"SPC-{specimen:06}")
        return self.post("/checks", client=client, purpose=target,
                         patient=f"PAT-{patient:06}", specimen=f"SPC-{specimen:06}")

    def draft(self):
        patient = "PAT-000001"
        key = self.post("/checks", patient=patient, purpose="Register", confirmed=True)
        order = self.post("/orders", 201, self.login("doctor"), patient=patient,
                          priority="Routine", retry=key["check"], kind="Serum", test="Glucose")
        return dict(patient=patient, check=key["check"], accession="A-123", order=order["ref"],
                    retry="create-01", kind="Serum", test="Glucose")

    def test_18_order_permissions_and_cancellation(self):
        doc = self.login("doctor")
        fields = dict(patient="PAT-000001", kind="Serum", test="Glucose",
                      priority="Urgent", retry="first")
        for client in (self.admin, self.login("collection"), self.login("lab")):
            self.post("/orders", 403, client, **fields)
        order = self.post("/orders", 201, doc, **fields)
        self.assertEqual(order, self.post("/orders", 201, doc, **fields))
        self.post("/orders", 409, doc, **{**fields, "test": "Other"})
        self.assertEqual(self.get("/orders?pending=true")["total"], 1)
        self.post(f"/orders/{order['id']}/cancel", client=doc, reason="Duplicate")
        self.assertEqual(self.get("/orders?pending=true")["total"], 0)
        draft = self.draft()
        self.post("/specimens", 409, **{**draft, "order":order["ref"]})
        self.post("/specimens", 409, **{**draft, "kind":"Plasma"})
        self.post("/specimens", 422, **{k:v for k,v in draft.items() if k!="order"})
        self.post("/specimens", 201, **draft)
        self.post("/specimens", 409, **{**self.draft(), "order":draft["order"],
                                        "retry":"reuse", "accession":"OTHER"})

    def test_19_wrong_bedside_patient_and_wrong_lab_order(self):
        self.post("/specimens/6/transitions", 409, patient="PAT-000001", confirmed=True,
                  status="Collected", version=1, retry="c", collector="D1", collected="2026-01-01T12:00:00Z")
        self.assertIsNone(self.get("/specimens/6")["code"])
        lab = self.login("lab")
        ticket = self.check(lab, "Received at lab", 4, 4)
        mismatch = self.post("/checks", client=lab, purpose="Received at lab",
                             order="HIST-000005", specimen="SPC-000004")
        self.assertFalse(mismatch["match"])
        self.post("/specimens/4/transitions", 409, lab, status="Received at lab",
                  version=1, retry="wrong", check=ticket["check"])
        self.assertEqual(self.get("/specimens/4")["status"], "In transit")

    def test_20_upgrade_preserves_existing_labels(self):
        # Reconstruct the v1 layout only in this test's private database copy.
        with main.connect() as db:
            before = db.execute("select token from codes where sid=4").fetchone()[0]
            db.execute("drop table orders")
            db.execute("delete from users where username='doctor'")
            db.execute("pragma user_version=1")
        main.initialize()
        main.initialize()
        self.login("doctor")
        self.assertEqual(self.get("/orders")["total"], 24)
        label = self.post("/scan", kind="specimen", value=before)
        self.assertEqual(label["ref"], "SPC-000004")
        self.assertEqual(label["order_ref"], "HIST-000004")

    def test_01_same_name_and_dob_requires_review(self):
        p = self.get("/patients/1")
        fields = dict(name=p["name"], dob=p["dob"], mrn="00123")
        self.post("/patients", 409, **fields)
        new = self.post("/patients", 201, reviewed=True, **fields)
        self.assertNotEqual(new["id"], p["id"])
        self.assertEqual(self.post("/patients/search", q=p["name"])["total"], 2)

    def test_02_invalid_patient_input(self):
        for dob in ("2039-11-32", "9999-01-01", ""):
            self.post("/patients", 422, dob=dob, name="Sample", mrn="1")
        self.post("/patients", 422, dob="1990-01-01", name="  ", mrn="1")
        self.assertEqual(self.get("/reports/summary")["patients"], 8)

    def test_03_duplicate_mrn_normalization(self):
        self.post("/patients", 409, mrn=" demo-0001 ", name="Sample", dob="1980-01-01")

    def test_04_lookup_is_read_only(self):
        before = self.get("/specimens/4")
        scan = self.post("/scan", kind="specimen", value=before["ref"])
        self.assertEqual((scan["pid"], scan["version"]), (4, before["version"]))
        self.assertEqual(self.get("/specimens/4")["status"], before["status"])
        self.post("/scan", 404, kind="patient", value=before["ref"])
        self.post("/scan", 404, kind="patient", value="PAT-999999")

    def test_05_registration_requires_independent_confirmation(self):
        self.post("/checks", 422, patient="PAT-000001", purpose="Register", confirmed=False)
        draft = self.draft()
        self.post("/specimens", 409, **{**draft, "patient":"PAT-000002"})
        self.post("/specimens", 422, **{**draft, "test":" "})
        self.assertEqual(self.get("/specimens")["total"], 24)

    def test_06_duplicate_accession_and_retry_conflict(self):
        draft = self.draft()
        saved = self.post("/specimens", 201, **draft)
        self.assertEqual(self.post("/specimens", 201, **draft)["id"], saved["id"])
        self.post("/specimens", 409, **{**draft, "kind":"Plasma"})
        self.post("/specimens", 409, **{**self.draft(), "retry":"second"})
        self.assertEqual(self.get("/specimens")["total"], 25)

    def test_07_collection_times_and_collector(self):
        for when in ("1900-01-01T12:00:00Z", "9999-01-01T00:00:00Z", "invalid", "2026-01-01", "2026-01-01T12:00:00"):
            self.post("/specimens/6/transitions", 422, **dict(
                status="Collected", version=1, retry="c", collector="Q", collected=when))
        self.post("/specimens/6/transitions", 422, status="Collected", version=1,
                  retry="c", collector="", collected="2026-01-01T12:00:00Z")
        self.assertIsNone(self.get("/specimens/6")["code"])

    def test_08_audit_failure_rolls_back_collection(self):
        payload = dict(status="Collected", version=1, retry="collect",
                       patient="PAT-000006", confirmed=True, collector="D1", collected="2026-01-01T12:00:00Z")
        with patch("main.event", side_effect=sqlite3.OperationalError("offline")):
            self.post("/specimens/6/transitions", 503, **payload)
        self.assertIsNone(self.get("/specimens/6")["code"])
        saved = self.post("/specimens/6/transitions", **payload)
        self.assertIsNotNone(saved["code"])
        self.assertEqual((saved["name"], saved["dob"], saved["age"]), ("Amir Example", "1996-05-03", 29))
        printed = self.post("/specimens/6/exports", code=saved["code"], action="Print")
        self.assertEqual(printed["age"], 29)
        self.assertEqual(saved["version"], 2)

    def test_09_mismatch_invalidates_previous_match(self):
        c = self.login("collection")
        passed = self.check(c)
        self.assertFalse(self.check(c, patient=1)["match"])
        self.post("/specimens/3/transitions", 409, client=c,
                  **dict(status="In transit", version=1, retry="move", check=passed["check"]))
        self.assertEqual(self.get("/specimens/3")["status"], "Collected")
        self.assertEqual(self.get("/events")["items"][1]["action"], "Mismatch")

    def test_10_expired_verification(self):
        c = self.login("collection")
        key = self.check(c)["check"]
        with main.connect() as db:
            db.execute("update checks set expires=0")
        self.post("/specimens/3/transitions", 409, client=c,
                  **dict(status="In transit", version=1, retry="move", check=key))

    def test_11_duplicate_receipt_is_atomic(self):
        clients = [self.login("lab") for _ in range(2)]
        tickets = [self.check(c, "Received at lab", 4, 4)["check"] for c in clients]
        def receive(i):
            return clients[i].post("/specimens/4/transitions", json=dict(
                status="Received at lab", check=tickets[i], version=1, retry=f"recv-{i}"))
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            responses = list(pool.map(receive, (0, 1)))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409])
        history = self.get("/specimens/4")["history"]
        self.assertEqual(sum(h["action"] == "Received at lab" for h in history), 1)

    def test_12_disallowed_transition_and_missing_reasons(self):
        lab = self.login("lab")
        for target, specimen, expected in (("Completed",4,409),("Rejected",4,422),("Cancelled",6,422)):
            self.post(f"/specimens/{specimen}/transitions", expected,
                      client=self.admin if target=="Cancelled" else lab,
                      **dict(status=target, version=1, retry="try"))

    def test_13_held_and_terminal_labels(self):
        self.post("/specimens/4/holds", version=1, reason="Review")
        for i in (4, 5):
            s = self.get(f"/specimens/{i}")
            self.post(f"/specimens/{i}/exports", 409, code=s["code"], action="Print")
            self.assertEqual(self.admin.get(f"/codes/{s['code']}/png").status_code, 409)

    def test_14_code_replacement_and_render_recovery(self):
        s = self.get("/specimens/4")
        old = s["code"]
        with patch("main.qrcode.QRCode.make_image", side_effect=OSError("renderer unavailable")):
            self.assertEqual(self.admin.get(f"/codes/{old}/png").status_code, 503)
        self.assertTrue(self.admin.get(f"/codes/{old}/png").content.startswith(b"\x89PNG"))
        new = self.post(f"/codes/{old}/replace", reason="Lost copy")
        self.assertEqual(new["ref"], s["ref"])
        self.assertNotEqual(new["code"], old)
        self.post("/specimens/4/exports", 409, code=old, action="Download")

    def test_15_permissions_and_session_expiry(self):
        lab = self.login("lab")
        self.assertEqual(lab.get("/events").status_code, 403)
        self.post("/patients/search", 403, client=lab, q="Mira")
        with main.connect() as db:
            db.execute("update sessions set last=0")
        self.assertEqual(self.admin.get("/me").status_code, 401)

    def test_16_filtering_and_pagination(self):
        first = self.get("/specimens")
        second = self.get("/specimens?page=2")
        self.assertEqual(len(first["items"]), 10)
        self.assertEqual(len({s["id"] for s in first["items"]+second["items"]}), 20)
        queue = self.get("/specimens?status=In%20transit")
        self.assertEqual(queue["total"], self.get("/reports/summary")["statuses"]["In transit"])
        self.assertTrue(all(s["status"]=="In transit" for s in queue["items"]))
        self.assertEqual(self.admin.get("/specimens?day=bad").status_code, 422)

    def test_17_settings_and_exports(self):
        self.post("/facility", 422, name="Test", zone="Unknown/Time")
        self.post("/facility", name="Test", zone="UTC")
        self.assertEqual(self.get("/me")["facility"]["zone"], "UTC")
        code = self.get("/patients/1")["code"]
        for action, day, expected in (("Download", 2, 34), ("Print", 3, 35)):
            instant = main.datetime(2026, 5, day, tzinfo=main.timezone.utc)
            with patch("main.datetime", wraps=main.datetime) as clock:
                clock.now.return_value = instant
                label = self.post("/patients/1/exports", code=code, action=action)
            self.assertEqual((label["dob"], label["age"]), ("1991-05-03", expected))
            self.assertEqual(self.get("/events")["items"][0]["action"], action+" requested")


    def test_hospital_is_authoritative(self):
        self.assertTrue(self.get("/hospital/status")["online"])
        p = self.post("/hospital/patients", 201, name="Portal Demo", dob="1998-03-01", mrn="HIS-90")
        with sqlite3.connect(main.DB + ".hospital") as db:
            self.assertIsNone(db.execute("select name from sqlite_master where name='specimens'").fetchone())
            db.execute("update patients set name='Changed Demo' where id=?", (p["id"],))
        self.assertEqual(self.post("/emergency/lookup", value="HIS-90")["name"], "Changed Demo")
        self.assertEqual(self.get("/hospital/patients/" + str(p["id"]))["name"], "Changed Demo")

    def test_outage_and_lab_recovery(self):
        self.assertTrue(self.get("/hospital/status")["online"])
        with patch("integration.send", side_effect=main.HTTPException(503, "Offline")):
            self.post("/emergency/lookup", 503, value="PAT-000001")
            self.post("/hospital/patients", 503, name="Offline", mrn="TEST-0", dob="1999-01-01")
            self.post("/specimens/4/holds", version=1, reason="Demo hold")
            self.assertEqual(self.get("/hospital/status")["queued"], 1)
        self.assertEqual(self.get("/hospital/status")["queued"], 0)
        self.assertEqual(self.get("/hospital/orders?q=SPC-000004")["items"][0]["status"], "On hold")
        self.assertFalse(self.post("/hospital/patients/search", q="TEST-0")["total"])
        with sqlite3.connect(main.DB + ".hospital") as db:
            self.assertEqual(db.execute("select count(*) from lab where sid=4").fetchone()[0], 1)

    def test_emergency_external_retry_and_dispatch(self):
        collector = self.login("collection")
        p = self.post("/emergency/lookup", client=collector, value="demo-0001")
        self.assertEqual(p["ref"], "PAT-000001")
        self.assertIsInstance(p["age"], int)
        b = dict(value=p["mrn"], check=p["check"], external=True, confirmed=True,
                 kind="Whole blood", test="CBC")
        self.post("/emergency/collect", 422, collector, **{**b, "confirmed": False})
        self.post("/emergency/collect", 409, collector, **{**b, "value": "DEMO-0002"})
        s = self.post("/emergency/collect", 201, collector, **b)
        self.assertEqual((s["status"], s["doctor"], s["priority"]), ("Collected", "External request", "Urgent"))
        self.assertEqual((s["name"], s["age"]), (p["name"], p["age"]))
        self.assertNotIn("dob", p)
        self.assertEqual(self.post("/emergency/collect", 201, collector, **b)["id"], s["id"])
        self.post("/emergency/collect", 409, collector, **{**b, "test": "Other"})
        check = self.check(collector, patient=1, specimen=s["id"])
        self.post(f"/specimens/{s['id']}/transitions", client=collector,
                  status="In transit", version=s["version"], check=check["check"], retry="dispatch-em")
        lab = self.login("lab")
        result = self.post("/checks", client=lab, purpose="Received at lab",
                           order=s["order_ref"], specimen=s["ref"])
        self.assertTrue(result["match"])
        item = self.get("/hospital/orders?q=" + s["ref"])["items"][0]
        self.assertEqual((item["status"], item["ref"]), ("In transit", s["order_ref"]))

    def test_emergency_pending_and_stale(self):
        d = self.draft()
        p = self.post("/emergency/lookup", value=d["patient"])
        self.assertEqual(p["pending"][0]["ref"], d["order"])
        b = dict(value=p["ref"], check=p["check"], confirmed=True, test=d["test"], kind=d["kind"])
        self.post("/emergency/collect", 409, external=True, **b)
        self.post("/emergency/collect", 409, order=d["order"], **{**b, "test": "Other"})
        s = self.post("/emergency/collect", 201, order=d["order"], **b)
        self.assertEqual(s["doctor"], "doctor")
        again = self.post("/emergency/lookup", value=d["patient"])
        self.assertFalse(again["pending"])
        self.post("/emergency/collect", 409, order=d["order"], **{**b, "check": again["check"]})

    def test_emergency_access_and_rescan(self):
        for role in ("lab", "doctor"):
            user = self.login(role)
            self.post("/emergency/lookup", 403, user, value="PAT-000001")
            self.post("/emergency/collect", 403, user)
        p = self.post("/emergency/lookup", value="PAT-000001")
        self.post("/emergency/lookup", 404, value="SPC-000001")
        self.post("/emergency/collect", 409, value=p["ref"], check=p["check"],
                  confirmed=True, external=True, test="CBC", kind="Whole blood")


if __name__ == "__main__":
    unittest.main(verbosity=2)
