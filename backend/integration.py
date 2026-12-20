"""HTTP boundary and durable, versioned lab status delivery."""
import os
import sqlite3
import secrets
from functools import lru_cache

import httpx
from fastapi import HTTPException


def setup(c):
    c.executescript("""
        CREATE TABLE IF NOT EXISTS integration(id INTEGER PRIMARY KEY, source TEXT, ready INTEGER);
        CREATE TABLE IF NOT EXISTS outbox(sid INTEGER PRIMARY KEY REFERENCES specimens);
        CREATE TRIGGER IF NOT EXISTS queue_registration AFTER INSERT ON specimens
          BEGIN INSERT OR IGNORE INTO outbox VALUES(new.id); END;
        CREATE TRIGGER IF NOT EXISTS queue_progress AFTER UPDATE OF version ON specimens
          BEGIN INSERT OR IGNORE INTO outbox VALUES(new.id); END;
    """)
    if c.execute("insert or ignore into integration values(1,?,0)", (secrets.token_hex(24),)).rowcount:
        c.execute("insert or ignore into outbox select id from specimens")


@lru_cache(maxsize=4)
def transport(url):
    return httpx.Client(base_url=url, timeout=2.5, trust_env=False)


def send(source, path, data):
    try:
        client = transport(os.environ["HIS_URL"])
        response = client.post("/v1/" + path, json=data, headers={
            "x-his-key": os.environ["HIS_KEY"], "x-source": source,
        })
        if response.status_code in (404, 409):
            raise HTTPException(response.status_code, response.json()["detail"])
        response.raise_for_status()
        return response.json()
    except (KeyError, ValueError, httpx.HTTPError):
        raise HTTPException(503, "Hospital API unavailable. Retry when connected.")


def call(c, path, **data):
    source, ready = c.execute("select source,ready from integration").fetchone()
    if not ready:
        # One-time import for pre-integration databases, preserving existing wristbands.
        patients = [dict(p) for p in c.execute("""select p.*,q.token from patients p
                    join codes q on q.pid=p.id and q.revoked is null""")]
        orders = [dict(o) for o in c.execute("select * from orders")]
        send(source, "bootstrap", dict(patients=patients, orders=orders))
        c.execute("update integration set ready=1")
    return send(source, path, data)


def flush(c):
    items = [dict(r) for r in c.execute("""select s.id,s.ref,s.pid,s.version,s.kind,s.test,
            case when s.held then 'On hold' else s.status end status, o.ref order_ref
            from outbox b join specimens s on b.sid=s.id join orders o on o.sid=s.id""")]
    if items:
        result = call(c, "lab", items=items)
        if result.get("accepted") != len(items):
            raise HTTPException(503, "Hospital did not acknowledge all updates.")
        c.executemany("delete from outbox where sid=?", [(s["id"],) for s in items])
    return len(items)


def deliver(connect):
    try:
        with connect() as c:
            flush(c)
    except (HTTPException, sqlite3.Error):
        # The specimen is already committed. Keep the queue for the next attempt.
        pass


def cache_order(c, order):
    c.execute("""insert into orders(id,ref,pid,doctor,kind,test,priority,created,request_key,cancelled)
        values(:id,:ref,:pid,:doctor,:kind,:test,:priority,:created,:request_key,:cancelled)
        on conflict(id) do update set cancelled=excluded.cancelled""", order)
    return order["ref"]


def cache_patient(c, p):
    c.execute("""insert into patients(id,ref,mrn,name,dob,created,creator,version)
                 values(:id,:ref,:mrn,:name,:dob,:created,:creator,:version)
                 on conflict(id) do update set name=excluded.name,dob=excluded.dob,
                 mrn=excluded.mrn,version=excluded.version""", p)
    current = c.execute("select token from codes where pid=? and revoked is null", (p["id"],)).fetchone()
    if not current or current[0] != p["token"]:
        c.execute("update codes set revoked=datetime('now') where pid=? and revoked is null", (p["id"],))
        c.execute("insert into codes(token,pid,issued) values(?,?,datetime('now'))", (p["token"], p["id"]))
        c.execute("delete from checks where pid=?", (p["id"],))
    for order in p.get("orders", []):
        cache_order(c, order)
    return p["id"]


def lookup(c, value, mrn=False):
    return cache_patient(c, call(c, "patients/lookup", value=value, mrn=mrn))
