"""Private simulated hospital API. No access to SpecimenSafe storage."""
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from fastapi import Depends, FastAPI, HTTPException, Request


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def require(condition, detail, status=409):
    if not condition:
        raise HTTPException(status, detail)


def build_app(path):
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS source(key TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS patients(
          id INTEGER PRIMARY KEY, ref TEXT UNIQUE, name TEXT, dob TEXT,
          mrn TEXT UNIQUE, created TEXT, creator TEXT, token TEXT UNIQUE, version INTEGER);
        CREATE TABLE IF NOT EXISTS orders(
          id INTEGER PRIMARY KEY, ref TEXT UNIQUE, pid INTEGER REFERENCES patients,
          doctor TEXT, kind TEXT, test TEXT, priority TEXT, created TEXT,
          request_key TEXT UNIQUE, cancelled TEXT);
        CREATE TABLE IF NOT EXISTS lab(
          sid INTEGER PRIMARY KEY, specimen_ref TEXT UNIQUE, oid INTEGER UNIQUE REFERENCES orders,
          status TEXT, version INTEGER, updated TEXT);
        """)

    def connection(request: Request):
        secret = os.environ.get("HIS_KEY", "")
        require(secret and secrets.compare_digest(request.headers.get("x-his-key", ""), secret),
                "Hospital service authorization required.", 403)
        with closing(sqlite3.connect(path, check_same_thread=False)) as c, c:
            c.row_factory = sqlite3.Row
            c.execute("pragma foreign_keys=on")
            c.execute("begin immediate")
            origin = c.execute("select key from source").fetchone()
            key = request.headers.get("x-source")
            if not origin and request.url.path == "/v1/bootstrap" and key:
                c.execute("insert into source values(?)", (key,))
            else:
                require(origin and origin["key"] == key, "Hospital dataset mismatch. Check both volumes.", 503)
            yield c

    api = FastAPI(title="Simulated RIC hospital", docs_url=None, redoc_url=None)

    @api.get("/health")
    def health():
        return {"ok": True}

    @api.post("/v1/bootstrap")
    def bootstrap(data: dict, c=Depends(connection)):
        if c.execute("select 1 from patients").fetchone():
            return {"ready": True}
        c.executemany("""insert into patients values(:id,:ref,:name,:dob,:mrn,:created,
                     :creator,:token,:version)""", data["patients"])
        c.executemany("""insert into orders values(:id,:ref,:pid,:doctor,:kind,:test,
                     :priority,:created,:request_key,:cancelled)""", data["orders"])
        return {"ready": True}

    @api.post("/v1/patients")
    def register(data: dict, c=Depends(connection)):
        old = c.execute("select * from patients where mrn=?", (data["mrn"],)).fetchone()
        if old:
            require(all(old[k] == data[k] for k in ("name","dob","creator")), "MRN already registered.")
            return dict(old)  # recovery if the gateway lost the first response
        pid = c.execute("""insert into patients(name,dob,mrn,created,creator,token,version)
                         values(:name,:dob,:mrn,:created,:creator,:token,1)""",
                        {**data, "created": now(), "token": "P.1." + secrets.token_urlsafe(24)}).lastrowid
        c.execute("update patients set ref=? where id=?", (f"PAT-{pid:06}", pid))
        return dict(c.execute("select * from patients where id=?", (pid,)).fetchone())

    @api.post("/v1/patients/replace")
    def replace(data: dict, c=Depends(connection)):
        c.execute("update patients set token=?,version=version+1 where id=? and version=?",
                  ("P.1." + secrets.token_urlsafe(24), data["id"], data["version"]))
        return dict(c.execute("select * from patients where id=?", (data["id"],)).fetchone())

    @api.post("/v1/patients/lookup")
    def lookup(data: dict, c=Depends(connection)):
        value = data["value"]
        results = c.execute("""select * from patients where ref=? or token=? or (mrn=? and ?)""",
                            (value.upper(), value, value.upper(), data.get("mrn", False))).fetchall()
        require(results, "Patient not found. Check the code and try again.", 404)
        require(len(results) == 1, "Ambiguous identifier. Scan the patient QR.")
        p = dict(results[0])
        p["orders"] = [dict(r) for r in c.execute("""select o.* from orders o left join lab l
                       on o.id=l.oid where pid=? and sid is null""", (p["id"],))]
        return p

    def page(c, sql, params, number):
        total = c.execute("select count(*) from ("+sql+")", params).fetchone()[0]
        result = c.execute(sql+" limit 10 offset ?", (*params, 10 * max(0,number-1)))
        return dict(total=total, items=[dict(r) for r in result])

    @api.post("/v1/patients/search")
    def patients(data: dict, c=Depends(connection)):
        return page(c, """select id,ref,name,dob,mrn,created,creator,version from patients
                    where instr(upper(name),?) or mrn=? or ref=? order by id desc""",
                    (data["q"],)*3, data["page"])

    @api.post("/v1/orders")
    def order(data: dict, c=Depends(connection)):
        old = c.execute("select * from orders where request_key=?", (data["request_key"],)).fetchone()
        if old:
            require(all(old[k] == data[k] for k in ("pid","kind","test","priority","doctor")),
                    "Order changed. Review existing orders.")
            return dict(old)
        oid = c.execute("""insert into orders(pid,doctor,kind,test,priority,created,request_key)
                      values(:pid,:doctor,:kind,:test,:priority,:created,:request_key)""",
                      {**data, "created": now()}).lastrowid
        c.execute("update orders set ref=? where id=?", (f"ORD-{oid:06}", oid))
        return dict(c.execute("select * from orders where id=?", (oid,)).fetchone())

    @api.post("/v1/orders/cancel")
    def cancel(data: dict, c=Depends(connection)):
        require(c.execute("""update orders set cancelled=coalesce(cancelled,?)
                 where id=? and doctor=? and not exists(select 1 from lab where oid=orders.id)""",
                 (now(), data["id"], data["doctor"])).rowcount, "Order already processed.")
        return {"ok": True}

    @api.post("/v1/orders/search")
    def orders(data: dict, c=Depends(connection)):
        sql = """select o.id,o.ref,o.pid,o.doctor,o.test,o.kind,o.priority,o.created,l.sid,
          p.name,p.ref patient_ref,p.mrn,p.dob,l.specimen_ref,
          case when o.cancelled is not null then 'Cancelled' else coalesce(l.status,'Pending') end status
          from orders o join patients p on p.id=o.pid left join lab l on l.oid=o.id
          where (instr(upper(p.name),?) or p.mrn=? or p.ref=? or o.ref=?
                 or l.specimen_ref=? or instr(upper(o.test),?)) """
        if data["pending"]:
            sql += "and l.sid is null and o.cancelled is null "
        return page(c, sql + """order by (l.sid is null and o.cancelled is null) desc,
                    (o.priority='Urgent') desc,o.id desc""", (data["q"],)*6, data["page"])

    @api.post("/v1/lab")
    def sync(data: dict, c=Depends(connection)):
        for item in data["items"]:
            order = c.execute("""select id from orders where ref=:order_ref and pid=:pid
                              and kind=:kind and test=:test and cancelled is null""", item).fetchone()
            require(order, "Hospital order mismatch.")
            c.execute("""insert into lab values(:id,:ref,:oid,:status,:version,:updated)
                     on conflict(sid) do update set status=excluded.status,
                     version=excluded.version,updated=excluded.updated
                     where excluded.version>lab.version and excluded.oid=lab.oid""",
                      {**item, "oid": order["id"], "updated": now()})
        return {"accepted": len(data["items"])}

    return api


def factory():
    return build_app(os.environ["HIS_DATABASE"])
