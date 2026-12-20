import integration as his
import asyncio
from contextlib import asynccontextmanager, suppress
import os, sqlite3, secrets, hashlib, json, time, io, re
from threading import BoundedSemaphore
from datetime import datetime, timezone, timedelta, date
from zoneinfo import ZoneInfo, available_timezones
from contextlib import contextmanager
from fastapi import FastAPI, Request, HTTPException, Response, Depends
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.concurrency import run_in_threadpool
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
import qrcode

DB = os.getenv("DATABASE", "demo.db")
HOSTED = os.getenv("RENDER_DEMO") == "1"
password_slots = BoundedSemaphore(2)
secure = os.getenv("SECURE_COOKIE") == "1"
ph = PasswordHasher()
class TransactionRoute(APIRoute):
    """Commit before sending a success response, including the audit write."""
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def committed(request):
            response = await handler(request)
            db = getattr(request.state, "transaction", None)
            if db is not None:
                queued = db.execute("select 1 from outbox limit 1").fetchone()
                await run_in_threadpool(db.commit)
                if queued and request.method == "POST":
                    await run_in_threadpool(his.deliver, connect)
            return response

        return committed


@asynccontextmanager
async def lifespan(app):
    async def retry_updates():
        while True:
            await asyncio.sleep(30)
            await run_in_threadpool(his.deliver, connect)
    job = asyncio.create_task(retry_updates())
    try:
        yield
    finally:
        job.cancel()
        with suppress(asyncio.CancelledError):
            await job


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.router.route_class = TransactionRoute
V = "/api/v1"
DOCTOR = "Doctor"
ADMIN, COL, LAB = "Administrator", "Collection staff", "Lab technician"
states = [
    "Registered",
    "Collected",
    "In transit",
    "Received at lab",
    "Under testing",
    "Completed",
    "Rejected",
    "Cancelled",
]
terminal = states[5:]
rules = {
    "Collected": (states[:1], [ADMIN, COL]),
    "In transit": (states[1:2], [COL]),
    "Received at lab": (states[2:3], [LAB]),
    "Under testing": (states[3:4], [LAB]),
    "Completed": (states[4:5], [LAB]),
    "Rejected": (states[2:4], [LAB]),
    "Cancelled": (states[:2], [ADMIN]),
}


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def require(ok, msg="Action unavailable for your role.", status=403):
    if not ok:
        raise HTTPException(status, msg)


def field(body, key, limit=100):
    val = body.get(key)
    require(
        isinstance(val, str) and 0 < len(val.strip()) <= limit,
        f'Check {key.replace("_"," ")}.',
        422,
    )
    return val.strip()


def one(c, sql, *args):
    row = c.execute(sql, args).fetchone()
    return dict(row) if row else None


def rows(c, sql, *args):
    return [dict(r) for r in c.execute(sql, args)]


@contextmanager
def connect(database=None):
    c = sqlite3.connect(database or DB, timeout=10, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("pragma foreign_keys=on")
    try:
        c.execute("begin immediate")
        yield c
        c.commit()
    finally:
        c.close()


def event(c, u, action, ref="", detail="", pid=None, sid=None):
    return c.execute(
        "insert into events(actor,action,ref,detail,pid,sid,at) values(?,?,?,?,?,?,?)",
        (u["username"], action, ref, detail, pid, sid, stamp()),
    ).lastrowid


def issue(c, pid=None, sid=None):
    token = ("P" if pid else "S") + ".1." + secrets.token_urlsafe(24)
    c.execute(
        "insert into codes(token,pid,sid,issued) values(?,?,?,?)",
        (token, pid, sid, stamp()),
    )


def initialize():
    with connect() as c:
        c.executescript(
            """
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE,name TEXT,role TEXT,password TEXT,active INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid INTEGER REFERENCES users,last INTEGER);
        CREATE TABLE IF NOT EXISTS patients(id INTEGER PRIMARY KEY AUTOINCREMENT,ref TEXT UNIQUE,mrn TEXT UNIQUE,name TEXT,dob TEXT,created TEXT,creator TEXT,version INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS specimens(id INTEGER PRIMARY KEY AUTOINCREMENT,ref TEXT UNIQUE,pid INTEGER NOT NULL REFERENCES patients,accession TEXT UNIQUE,kind TEXT,test TEXT,status TEXT,held INTEGER DEFAULT 0,collector TEXT,collected TEXT,created TEXT,creator TEXT,version INTEGER DEFAULT 1,snapshot TEXT);
        CREATE TABLE IF NOT EXISTS codes(id INTEGER PRIMARY KEY,token TEXT UNIQUE,pid INTEGER REFERENCES patients,sid INTEGER REFERENCES specimens,issued TEXT,revoked TEXT,CHECK ((pid IS NULL) != (sid IS NULL)));
        CREATE UNIQUE INDEX IF NOT EXISTS patient_code ON codes(pid) WHERE revoked IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS sample_code ON codes(sid) WHERE revoked IS NULL;
        CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,actor TEXT,action TEXT,ref TEXT,detail TEXT,pid INTEGER REFERENCES patients,sid INTEGER REFERENCES specimens,at TEXT);
        CREATE INDEX IF NOT EXISTS patient_history ON specimens(pid,created);
        CREATE INDEX IF NOT EXISTS queue ON specimens(status,created);
        CREATE INDEX IF NOT EXISTS audit_dates ON events(at);
        CREATE TABLE IF NOT EXISTS checks(key TEXT PRIMARY KEY,session TEXT,pid INTEGER,sid INTEGER,version INTEGER,purpose TEXT,expires INTEGER);
        CREATE TABLE IF NOT EXISTS retries(uid INTEGER,key TEXT,hash TEXT,sid INTEGER REFERENCES specimens,PRIMARY KEY(uid,key));
        CREATE TABLE IF NOT EXISTS facility(id INTEGER PRIMARY KEY,name TEXT,zone TEXT);
        INSERT OR IGNORE INTO facility VALUES(1,'RIC Demo Lab','Asia/Karachi');
        CREATE TABLE IF NOT EXISTS orders(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE,
            pid INTEGER NOT NULL REFERENCES patients, doctor TEXT NOT NULL,
            kind TEXT NOT NULL, test TEXT NOT NULL, priority TEXT NOT NULL,
            created TEXT NOT NULL, sid INTEGER UNIQUE REFERENCES specimens,
            cancelled TEXT, request_key TEXT UNIQUE);
        CREATE INDEX IF NOT EXISTS patient_orders ON orders(pid,created);
        PRAGMA user_version=2;
        """
        )
        c.execute("begin immediate")
        if not one(c, "select id from users where username='doctor'"):
            c.execute("insert into users(username,name,role,password) values(?,?,?,?)",
                      ("doctor", "Dr Noor Khan", DOCTOR, ph.hash(os.environ["DEMO_PASSWORD"])))
        if one(c, "select id from users where username='admin'"):
            migrate_orders(c)
            return
        for user, name, role in [
            ("admin", "Amina Shah", ADMIN),
            ("collection", "Omar Ali", COL),
            ("lab", "Sara Noor", LAB),
        ]:
            c.execute(
                "insert into users(username,name,role,password) values(?,?,?,?)",
                (user, name, role, ph.hash(os.environ["DEMO_PASSWORD"])),
            )
        # Fictional onboarding records for exploring the dashboard
        for i, name in enumerate(
            [
                "Iris Sample",
                "Daniel Demo",
                "Nora Example",
                "Evan Sample",
                "Tara Demo",
                "Amir Example",
                "Zara Sample",
                "Hadi Demo",
            ],
            1,
        ):
            ref = f"PAT-{i:06}"
            c.execute(
                "insert into patients(ref,mrn,name,dob,created,creator) values(?,?,?,?,?,?)",
                (ref, f"DEMO-{i:04}", name, f"199{i}-05-03", stamp(), "demo"),
            )
            issue(c, pid=i)
        for i in range(1, 25):
            pid = (i - 1) % 8 + 1
            stage = [5, 3, 4, 1, 2, 5, 0, 2, 1, 0, 3, 2][i % 12]
            kind, test = [
                ("Whole blood", "CBC"),
                ("Serum", "Glucose"),
                ("Plasma", "PT / INR"),
                ("Serum", "Lipid profile"),
            ][i % 4]
            dt = (
                datetime.now(timezone.utc) - timedelta(hours=(24 - i) ** 1.6)
            ).isoformat(timespec="seconds")
            ref = f"SPC-{i:06}"
            c.execute(
                "insert into specimens(ref,pid,accession,kind,test,status,created,creator,collected,collector) values(?,?,?,?,?,?,?,?,?,?)",
                (
                    ref,
                    pid,
                    f"D-{i:03}",
                    kind,
                    test,
                    states[stage],
                    dt,
                    "demo",
                    dt if stage else None,
                    "Demo" if stage else None,
                ),
            )
            if stage:
                issue(c, sid=i)
            for status in states[: stage + 1]:
                c.execute(
                    "insert into events(actor,action,ref,pid,sid,at,detail) values('demo',?,?,?,?,?,'Demo fixture')",
                    (status, ref, pid, i, dt),
                )

        migrate_orders(c)


def migrate_orders(c):
    # Preserve existing IDs and QR codes. Distinguish historical data from signed orders.
    c.execute("""insert into orders(ref,pid,doctor,kind,test,priority,created,sid)
                 select printf('HIST-%06d',s.id),s.pid,
                 case when s.creator='demo' then 'Demo fixture' else 'Imported record' end,
                 s.kind,s.test,'Routine',s.created,s.id from specimens s
                 where not exists(select 1 from orders o where o.sid=s.id)""")


initialize()
with connect() as database:
    his.setup(database)


@app.middleware("http")
async def headers(request, call_next):
    if request.method != "GET" and request.headers.get("x-specimensafe") != "1":
        return JSONResponse({"detail": "Invalid request."}, 403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(sqlite3.Error)
async def database_error(request, e):
    if isinstance(e, sqlite3.IntegrityError):
        return JSONResponse(
            {"detail": "That identifier already exists. Check for an existing record."},
            409,
        )
    return JSONResponse(
        {
            "detail": "Storage unavailable. Check history before retrying.",
            "correlation_id": secrets.token_hex(6),
        },
        503,
    )


@app.get("/health")
def health():
    with sqlite3.connect(DB) as db:
        db.execute("select id from users limit 1").fetchone()
    return {"ok": True}


@app.post(V + "/sessions")
def login(body: dict, response: Response, request: Request):
    with password_slots, connect() as c:
        username = field(body, "username").lower()
        u = one(c, "select * from users where username=? and active=1", username)
        try:
            require(
                u and ph.verify(u["password"], field(body, "password", 128)),
                "Incorrect credentials.",
                401,
            )
        except VerificationError:
            raise HTTPException(401, "Incorrect credentials.")
        secret = secrets.token_urlsafe()
        c.execute("delete from sessions where last<?", (time.time() - 900,))
        c.execute(
            "insert into sessions values(?,?,?)", (digest(secret), u["id"], time.time())
        )
        response.set_cookie(
            "specimen",
            secret,
            httponly=True,
            samesite="strict",
            secure=secure,
        )
        event(c, u, "Signed in")
        return {"role": u["role"]}


def session(request: Request):
    with connect() as c:
        key = digest(request.cookies.get("specimen", ""))
        u = one(
            c,
            "select id,username,name,role,key from users join sessions on users.id=uid where key=? and active=1 and last>?",
            key,
            time.time() - 900,
        )
        require(u, "Sign in again to continue.", 401)
        request.state.transaction = c
        if request.headers.get("x-dashboard-refresh") != "1":
            c.execute("update sessions set last=? where key=?", (time.time(), key))
        yield c, u


@app.delete(V + "/sessions/current")
def logout(response: Response, ctx=Depends(session)):
    c, u = ctx
    c.execute("delete from sessions where key=?", (u["key"],))
    response.delete_cookie("specimen")
    return {"ok": True}


def patient(c, id):
    p = one(
        c,
        "select p.*,q.id code from patients p join codes q on q.pid=p.id and revoked is null where p.id=?",
        id,
    )
    require(p, "Patient not found.", 404)
    p["age"] = age_at(c, p["dob"], datetime.now(timezone.utc))
    return p


JOIN = """select s.id,s.ref,s.pid,s.accession,s.kind,s.test,s.status,s.held,s.collector,s.collected,s.created,s.creator,s.version,
o.ref order_ref,o.doctor,o.priority,o.created ordered_at,
p.name,p.dob,p.mrn,p.ref patient_ref,q.id code from specimens s left join orders o on o.sid=s.id join patients p on s.pid=p.id left join codes q on q.sid=s.id and q.revoked is null """


def age_at(c, birth_date, instant):
    zone = one(c, "select zone from facility where id=1")["zone"]
    day = instant.astimezone(ZoneInfo(zone)).date()
    dob = date.fromisoformat(birth_date)
    return day.year - dob.year - ((day.month, day.day) < (dob.month, dob.day))


def specimen(c, id):
    s = one(c, JOIN + "where s.id=?", id)
    require(s, "Specimen not found.", 404)
    if s["collected"]:
        # Reprints use the collection identity, including across birthdays.
        snapshot = json.loads(one(c, "select snapshot from specimens where id=?", id)["snapshot"] or "{}")
        for key in ("name", "dob", "mrn", "age"):
            if key in snapshot:
                s[key] = snapshot[key]
        if "age" not in s:
            s["age"] = age_at(c, s["dob"], datetime.fromisoformat(s["collected"]))
    return s


@app.get(V + "/me")
def me(ctx=Depends(session)):
    c, u = ctx
    return {
        **{k: u[k] for k in ("id", "name", "username", "role")},
        "facility": one(c, "select * from facility"),
    }


@app.post(V + "/hospital/patients", status_code=201)
@app.post(V + "/patients", status_code=201)
def register(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] in (ADMIN, COL))
    name, mrn, dob = (
        field(body, "name"),
        field(body, "mrn", 40).upper(),
        field(body, "dob"),
    )
    try:
        birthday = date.fromisoformat(dob)
    except ValueError:
        raise HTTPException(422, "Invalid birth date.")
    require(
        birthday <= date.today() and birthday.isoformat() == dob,
        "Check date of birth.",
        422,
    )
    require(
        not one(c, "select id from patients where mrn=?", mrn),
        "MRN already registered. Search for the patient.",
        409,
    )
    if one(
        c, "select id from patients where lower(name)=lower(?) and dob=?", name, dob
    ) and not body.get("reviewed"):
        raise HTTPException(
            409, "Similar patient found. Review the existing patient before continuing."
        )
    audit = event(c, u, "Patient registered")
    record = his.call(c, "patients", mrn=mrn, name=name, dob=dob, creator=u["username"])
    id = his.cache_patient(c, record)
    c.execute("update events set pid=?,ref=? where rowid=?", (id, record["ref"], audit))
    return patient(c, id)


def listing(c, query, params, page):
    total = one(c, "select count(*) n from (" + query + ")", *params)["n"]
    return {
        "items": rows(c, query + " limit 10 offset ?", *params, 10 * max(0, page - 1)),
        "total": total,
    }


@app.post(V + "/hospital/patients/search")
@app.post(V + "/patients/search")
def search(body: dict, page: int = 1, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] != LAB)
    q = str(body.get("q", "")).strip().upper()
    return his.call(c, "patients/search", q=q, page=page)


ORDER_QUERY = """select o.id,o.ref,o.pid,o.doctor,o.test,o.kind,o.priority,o.created,o.sid,
    p.name,p.ref patient_ref,p.mrn,p.dob,s.ref specimen_ref,
    case when o.cancelled is not null then 'Cancelled' when s.held then 'On hold'
         else coalesce(s.status,'Pending') end status
    from orders o join patients p on p.id=o.pid left join specimens s on s.id=o.sid """


@app.post(V + "/hospital/orders", status_code=201)
@app.post(V + "/orders", status_code=201)
def place_order(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == DOCTOR)
    pid = resolve(c, "patient", field(body, "patient"))
    kind, test, priority = field(body, "kind"), field(body, "test"), field(body, "priority")
    require(kind in ("Whole blood", "Plasma", "Serum") and priority in ("Routine", "Urgent"),
            "Choose a specimen type and priority.", 422)
    key = str(u["id"]) + ":" + field(body, "retry")
    old = one(c, ORDER_QUERY + "where o.request_key=?", key)
    if old:
        require((pid, kind, test, priority) == tuple(old[k] for k in ("pid","kind","test","priority")),
                "Order changed. Review existing orders.", 409)
        return old
    order = his.call(c, "orders", pid=pid, doctor=u["username"], kind=kind,
                     test=test, priority=priority, request_key=key)
    ref = his.cache_order(c, order)
    oid = order["id"]
    event(c, u, "Test ordered", ref, priority + " · " + test, pid)
    return one(c, ORDER_QUERY + "where o.id=?", oid)


@app.get(V + "/hospital/orders")
@app.get(V + "/orders")
def orders(page: int = 1, q: str = "", pending: bool = False, ctx=Depends(session)):
    c, _ = ctx
    his.flush(c)
    return his.call(c, "orders/search", q=q.strip().upper(), pending=pending, page=page)


@app.get(V + "/hospital/status")
def hospital_status(ctx=Depends(session)):
    c, _ = ctx
    pending = one(c, "select count(*) n from outbox")["n"]
    try:
        his.flush(c)
        orders = his.call(c, "orders/search", q="", pending=False, page=1)
        return {"online": True, "queued": 0, "orders": orders}
    except HTTPException:
        return {"online": False, "queued": pending, "orders": None}


@app.post(V + "/hospital/orders/{id}/cancel")
@app.post(V + "/orders/{id}/cancel")
def cancel_order(id: int, body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == DOCTOR)
    order = one(c, "select * from orders where id=? and sid is null and cancelled is null", id)
    require(order, "Order already processed. Refresh orders.", 409)
    require(order["doctor"] == u["username"])
    c.execute("update orders set cancelled=? where id=?", (stamp(), id))
    event(c, u, "Order cancelled", order["ref"], field(body, "reason", 200), order["pid"])
    his.call(c, "orders/cancel", id=id, doctor=u["username"])
    return {"ok": True}


@app.get(V + "/hospital/patients/{id}")
@app.get(V + "/patients/{id}")
def profile(id: int, page: int = 1, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] != LAB)
    his.lookup(c, f"PAT-{id:06}")
    p = patient(c, id)
    event(c, u, "Patient opened", p["ref"], pid=id)
    pending = rows(c, ORDER_QUERY + """where o.pid=? and o.sid is null and o.cancelled is null
                   order by (o.priority='Urgent') desc,o.id desc""", id)
    return {**p, "pending": pending, **listing(c, JOIN + "where s.pid=? order by s.id desc", (id,), page)}


@app.get(V + "/specimens")
def specimens(
    page: int = 1, q: str = "", status: str = "", day: str = "", ctx=Depends(session)
):
    c, u = ctx
    query = JOIN + "where 1=1"
    args = []
    if q:
        query += " and s.ref=?"
        args.append(q.strip().upper())
    if status:
        if status == "On hold":
            query += " and s.held=1"
        else:
            query += " and s.status=?"
            args.append(status)
    if day:
        zone = ZoneInfo(one(c, "select zone from facility")["zone"])
        try:
            start = datetime.combine(
                date.fromisoformat(day), datetime.min.time(), tzinfo=zone
            )
        except ValueError:
            raise HTTPException(422, "Invalid date.")
        query += " and s.created>=? and s.created<?"
        args.extend(
            t.astimezone(timezone.utc).isoformat()
            for t in (start, start + timedelta(days=1))
        )
    return listing(c, query + " order by s.id desc", args, page)


@app.get(V + "/specimens/{id}")
def details(id: int, ctx=Depends(session)):
    c, u = ctx
    s = specimen(c, id)
    event(c, u, "Specimen opened", s["ref"], sid=id)
    return {
        **s,
        "history": rows(
            c,
            "select * from events where sid=? and action!='Specimen opened' order by id desc",
            id,
        ),
    }


def resolve(c, kind, value):
    require(kind in ("patient", "specimen"), "Select a record type.", 422)
    if kind == "patient":
        try:
            return his.lookup(c, value)
        except HTTPException as exc:
            if exc.status_code == 404 and HOSTED and re.fullmatch(r"P[.]1[.][A-Za-z0-9_-]{32}", value):
                raise HTTPException(404, "QR read, but this label is inactive. Check for a replacement label or a demo reset.")
            raise
    table, col, prefix = (
        ("patients", "pid", "PAT") if kind == "patient" else ("specimens", "sid", "SPC")
    )
    if re.fullmatch(prefix + r"-[0-9]{6,}", value.upper()):
        result = one(c, f"select id from {table} where ref=?", value.upper())
    else:
        result = one(
            c, f"select {col} id from codes where token=? and revoked is null", value
        )
    require(
        result and result["id"],
        ("QR read, but this label is inactive. Check for a replacement label or a demo reset."
         if HOSTED and re.fullmatch(r"[PS][.]1[.][A-Za-z0-9_-]{32}", value)
         else f"{kind.title()} not found. Check the code and try again."),
        404,
    )
    return result["id"]


@app.post(V + "/scan")
def scan(body: dict, ctx=Depends(session)):
    c, u = ctx
    kind = field(body, "kind")
    c.execute("delete from checks where session=?", (u["key"],))
    try:
        id = resolve(c, kind, field(body, "value"))
    except HTTPException as exc:
        event(c, u, "Lookup failed")
        return JSONResponse({"detail": exc.detail}, exc.status_code)
    result = patient(c, id) if kind == "patient" else specimen(c, id)
    if kind == "patient" and u["role"] == LAB:
        result = {k: result[k] for k in ("name", "dob", "mrn", "ref", "id")}
    event(c, u, "Lookup", result["ref"], kind)
    return result


@app.post(V + "/checks")
def checks(body: dict, ctx=Depends(session)):
    c, u = ctx
    purpose = field(body, "purpose")
    if purpose == "Received at lab":
        require(u["role"] == LAB)
        c.execute("delete from checks where expires<? or session=?", (time.time(), u["key"]))
        sid = resolve(c, "specimen", field(body, "specimen"))
        s = specimen(c, sid)
        expected = one(c, "select * from orders where ref=? and cancelled is null",
                       field(body, "order").upper())
        require(s["status"] == "In transit" and not s["held"], "Specimen unavailable for receipt.", 409)
        if not expected or expected["sid"] != sid or any(expected[k] != s[k] for k in ("pid","kind","test")):
            event(c, u, "Mismatch", s["ref"], "Order mismatch", s["pid"], sid)
            return {"match": False}
        key = secrets.token_urlsafe()
        c.execute("insert into checks values(?,?,?,?,?,?,?)",
                  (key, u["key"], s["pid"], sid, s["version"], purpose, time.time() + 120))
        event(c, u, "Order matched", s["ref"], expected["ref"], s["pid"], sid)
        return {"match": True, "check": key}
    pid = resolve(c, "patient", field(body, "patient"))
    sid = None
    version = patient(c, pid)["version"]
    require(purpose in ("Compare", "In transit", "Release", "Register"),
            "Invalid check purpose.", 422)
    c.execute(
        "delete from checks where expires<? or session=?", (time.time(), u["key"])
    )
    if purpose == "Register":
        require(
            u["role"] != LAB and body.get("confirmed") is True,
            "Confirm the patient first.",
            422,
        )
    else:
        sid = resolve(c, "specimen", field(body, "specimen"))
        s = specimen(c, sid)
        version = s["version"]
        if s["pid"] != pid:
            event(c, u, "Mismatch", s["ref"], "Processing blocked", pid, sid)
            return {"match": False}
        event(c, u, "Records matched", s["ref"], purpose, pid, sid)
    key = secrets.token_urlsafe()
    c.execute(
        "insert into checks values(?,?,?,?,?,?,?)",
        (key, u["key"], pid, sid, version, purpose, time.time() + 120),
    )
    return {"match": True, "check": key}


def consume(c, u, body, pid, sid, version, purpose):
    change = c.execute(
        "delete from checks where key=? and session=? and pid=? and sid is ? and version=? and purpose=? and expires>?",
        (field(body, "check"), u["key"], pid, sid, version, purpose, time.time()),
    )
    require(change.rowcount == 1, "Repeat verification to continue.", 409)


def retry(c, u, body, operation):
    key = field(body, "retry")
    sig = digest(
        operation
        + json.dumps({k: v for k, v in body.items() if k != "check"}, sort_keys=True)
    )
    saved = one(c, "select * from retries where uid=? and key=?", u["id"], key)
    if saved:
        require(
            saved["hash"] == sig,
            "Request changed. Review history before retrying.",
            409,
        )
    return saved, sig


def save_result(c, u, body, sig, id):
    c.execute("insert into retries values(?,?,?,?)", (u["id"], body["retry"], sig, id))
    return specimen(c, id)


@app.post(V + "/specimens", status_code=201)
def create(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] in (ADMIN, COL))
    saved, sig = retry(c, u, body, "register")
    if saved:
        return specimen(c, saved["sid"])
    pid = resolve(c, "patient", field(body, "patient"))
    consume(c, u, body, pid, None, patient(c, pid)["version"], "Register")
    order = one(c, "select * from orders where ref=? and cancelled is null and sid is null",
                field(body, "order").upper())
    require(order and order["pid"] == pid, "Select a pending order for this patient.", 409)
    for k in ("kind", "test"):
        if k in body:
            require(field(body, k) == order[k], "Specimen details conflict with the order.", 409)
    id = c.execute(
        "insert into specimens(pid,accession,kind,test,status,creator,created) values(?,?,?,?,?,?,?)",
        (
            pid,
            field(body, "accession").upper(),
            order["kind"],
            order["test"],
            "Registered",
            u["username"],
            stamp(),
        ),
    ).lastrowid
    ref = f"SPC-{id:06}"
    c.execute("update specimens set ref=? where id=?", (ref, id))
    c.execute("update orders set sid=? where id=?", (id, order["id"]))
    event(c, u, "Registered", ref, order["ref"], pid, id)
    return save_result(c, u, body, sig, id)


@app.post(V + "/specimens/{id}/transitions")
def transition(id: int, body: dict, ctx=Depends(session)):
    c, u = ctx
    target = field(body, "status")
    require(target in rules and u["role"] in rules[target][1])
    saved, sig = retry(c, u, body, "change" + str(id))
    if saved:
        return specimen(c, id)
    s = specimen(c, id)
    require(
        not s["held"]
        and s["version"] == body.get("version")
        and s["status"] in rules[target][0],
        "State changed or action unavailable. Refresh this specimen.",
        409,
    )
    note = s["status"]
    if target == "Collected":
        try:
            value = field(body, "collected")
            local = datetime.fromisoformat(value)
            if local.tzinfo is None or "T" not in value:
                raise ValueError
            dt = local.astimezone(timezone.utc)
        except (ValueError, OverflowError):
            raise HTTPException(422, "Provide a collection date, time and UTC offset.")
        require(
            date.fromisoformat(s["dob"]) <= dt.date()
            and dt <= datetime.now(timezone.utc),
            "Check collection time.",
            422,
        )
        collector = field(body, "collector")
        require(resolve(c, "patient", field(body, "patient")) == s["pid"],
                "Patient mismatch. Collection blocked.", 409)
        require(body.get("confirmed") is True, "Confirm identity before collection.", 422)
        c.execute(
            "update specimens set collector=?,collected=?,snapshot=? where id=?",
            (
                collector,
                dt.isoformat(),
                json.dumps(
                    {
                        **s,
                        "age": age_at(c, s["dob"], dt),
                        "collector": collector,
                        "collected": dt.isoformat(),
                        "status": target,
                    }
                ),
                id,
            ),
        )
        issue(c, sid=id)
    if target in ("In transit", "Received at lab"):
        consume(c, u, body, s["pid"], id, s["version"], target)
    if target in ("Rejected", "Cancelled"):
        note += " — " + field(body, "reason", 200)
    c.execute(
        "update specimens set status=?,version=version+1 where id=?", (target, id)
    )
    event(c, u, target, s["ref"], note, s["pid"], id)
    return save_result(c, u, body, sig, id)


def emergency_patient(c, value):
    if re.match(r"^(SPC-|S[.])", value, re.I):
        raise HTTPException(404, "Scan a patient barcode, not a specimen.")
    return patient(c, his.lookup(c, value, mrn=not re.match(r"^P[.]", value, re.I)))


@app.post(V + "/emergency/lookup")
def emergency_lookup(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] in (ADMIN, COL))
    c.execute("delete from checks where expires<? or session=?", (time.time(), u["key"]))
    try:
        p = emergency_patient(c, field(body, "value"))
    except HTTPException as exc:
        event(c, u, "Emergency lookup failed")
        return JSONResponse({"detail": exc.detail}, exc.status_code)
    key = secrets.token_urlsafe()
    c.execute("insert into checks values(?,?,?,?,?,?,?)",
              (key, u["key"], p["id"], None, p["version"], "Emergency", time.time() + 120))
    pending = rows(c, """select ref,kind,test,priority from orders
                      where pid=? and sid is null and cancelled is null
                      order by (priority='Urgent') desc,id desc""", p["id"])
    event(c, u, "Emergency lookup", p["ref"], pid=p["id"])
    return dict(name=p["name"], age=p["age"], ref=p["ref"], mrn=p["mrn"], pending=pending, check=key)


@app.post(V + "/emergency/collect", status_code=201)
def emergency_collect(body: dict, ctx=Depends(session)):
    # The lookup is single-use. Retrying a lost response returns the same tube.
    c, u = ctx
    require(u["role"] in (ADMIN, COL))
    key = field(body, "check")
    payload = {**body, "retry": digest("emergency:" + key)}
    saved, sig = retry(c, u, payload, "emergency")
    if saved:
        return specimen(c, saved["sid"])
    p = emergency_patient(c, field(body, "value"))
    require(body.get("confirmed") is True, "Confirm patient and collection.", 422)
    consume(c, u, body, p["id"], None, p["version"], "Emergency")
    kind, test = field(body, "kind"), field(body, "test")
    if body.get("order"):
        ref = field(body, "order")
    else:
        require(body.get("external") is True and kind in ("Whole blood", "Serum", "Plasma"),
                "Confirm an external test request and specimen type.", 422)
        pending = one(c, """select id from orders where pid=? and kind=? and test=? collate nocase
                          and cancelled is null and sid is null and request_key is not ?""",
                      p["id"], kind, test, payload["retry"])
        require(not pending, "This test is already pending. Select the existing order.", 409)
        order = his.call(c, "orders", pid=p["id"], doctor="External request", kind=kind,
                         test=test, priority="Urgent", request_key=payload["retry"])
        ref = his.cache_order(c, order)
        event(c, u, "External request recorded", ref, test, p["id"])
    # Reuse standard registration and collection in this same SQLite transaction.
    check = checks(dict(patient=p["ref"], purpose="Register", confirmed=True), ctx)
    s = create(dict(patient=p["ref"], check=check["check"], order=ref, kind=kind,
                    test=test, accession="EM-" + secrets.token_hex(8),
                    retry=digest("register:" + key)), ctx)
    transition(s["id"], dict(status="Collected", version=s["version"], patient=p["ref"],
                             collector=u["username"], collected=stamp(), confirmed=True,
                             retry=digest("collect:" + key)), ctx)
    event(c, u, "Emergency collection", s["ref"], ref, p["id"], s["id"])
    return save_result(c, u, payload, sig, s["id"])


@app.post(V + "/specimens/{id}/holds")
def hold(id: int, body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] != DOCTOR)
    s = specimen(c, id)
    require(
        s["status"] not in terminal and s["version"] == body.get("version"),
        "Refresh this record.",
        409,
    )
    if s["held"]:
        require(u["role"] == ADMIN)
        if s["code"]:
            consume(c, u, body, s["pid"], id, s["version"], "Release")
        else:
            consume(
                c, u, body, s["pid"], None, patient(c, s["pid"])["version"], "Register"
            )
    c.execute("update specimens set held=1-held,version=version+1 where id=?", (id,))
    event(
        c,
        u,
        "Released" if s["held"] else "Held",
        s["ref"],
        field(body, "reason", 200),
        s["pid"],
        id,
    )
    return specimen(c, id)


def code(c, u, id):
    row = one(c, "select * from codes where id=? and revoked is null", id)
    require(row, "Code unavailable.", 404)
    if row["pid"]:
        require(u["role"] != LAB)
    else:
        s = specimen(c, row["sid"])
        require(
            not s["held"] and s["status"] not in terminal, "Label unavailable.", 409
        )
    return row


@app.get(V + "/codes/{id}/png")
def png(id: int, ctx=Depends(session)):
    c, u = ctx
    row = code(c, u, id)
    buffer = io.BytesIO()
    qr = qrcode.QRCode(
        box_size=14, border=4, error_correction=qrcode.constants.ERROR_CORRECT_M
    )
    qr.add_data(row["token"])
    try:
        qr.make_image().save(buffer, format="PNG")
    except OSError:
        raise HTTPException(503, "QR rendering unavailable. Reopen the saved record to retry.")
    return Response(buffer.getvalue(), media_type="image/png")


@app.post(V + "/codes/{id}/replace")
def replace(id: int, body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == ADMIN)
    row = code(c, u, id)
    reason = field(body, "reason")
    if row["pid"]:
        current = patient(c, row["pid"])
        his.cache_patient(c, his.call(c, "patients/replace", id=row["pid"], version=current["version"]))
    else:
        c.execute("update codes set revoked=? where id=?", (stamp(), id))
        issue(c, sid=row["sid"])
    c.execute("delete from checks where pid=? or sid=?", (row["pid"], row["sid"]))
    event(c, u, "QR replaced", str(id), reason, row["pid"], row["sid"])
    return patient(c, row["pid"]) if row["pid"] else specimen(c, row["sid"])


@app.post(V + "/specimens/{id}/exports")
@app.post(V + "/patients/{id}/exports")
def export(id: int, body: dict, request: Request, ctx=Depends(session)):
    c, u = ctx
    ispatient = "/patients/" in request.url.path
    item = patient(c, id) if ispatient else specimen(c, id)
    require(
        item["code"] and item["code"] == body.get("code"), "Refresh the QR code.", 409
    )
    code(c, u, item["code"])
    action = field(body, "action")
    require(action in ("Download", "Print"), "Invalid action.", 422)
    event(
        c,
        u,
        action + " requested",
        item["ref"],
        pid=id if ispatient else item["pid"],
        sid=None if ispatient else id,
    )
    return item


@app.get(V + "/events")
def events(page: int = 1, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == ADMIN)
    return listing(c, "select * from events order by id desc", (), page)


@app.get(V + "/reports/summary")
def report(ctx=Depends(session)):
    c, u = ctx
    zone = ZoneInfo(one(c, "select zone from facility")["zone"])
    today = datetime.now(zone).date()
    days = {
        str(today - timedelta(days=i)): {
            "Collected": 0,
            "Completed": 0,
            "Rejected": 0,
            "Mismatch": 0,
        }
        for i in reversed(range(7))
    }
    for row in c.execute(
        "select at,action from events where at>=?", (str(today - timedelta(days=7)),)
    ):
        day = str(datetime.fromisoformat(row["at"]).astimezone(zone).date())
        if day in days and row["action"] in days[day]:
            days[day][row["action"]] += 1
    return {
        "days": days,
        "patients": one(c, "select count(*) n from patients")["n"],
        "statuses": {
            r["status"]: r["n"]
            for r in c.execute(
                "select status,count(*) n from specimens group by status"
            )
        },
        "held": one(c, "select count(*) n from specimens where held=1")["n"],
    }


@app.get(V + "/staff")
def staff(ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == ADMIN)
    return rows(c, "select id,name,username,role,active from users")


@app.post(V + "/staff")
def account(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == ADMIN)
    if body.get("id"):
        target = one(c, "select * from users where id=?", body["id"])
        require(target and target["id"] != u["id"])
        require(not HOSTED or target["username"] not in ("doctor","collection","admin","lab"),
                "Shared demo accounts must stay active.", 409)
        c.execute("update users set active=1-active where id=?", (target["id"],))
        c.execute("delete from sessions where uid=?", (target["id"],))
        event(c, u, "Disabled" if target["active"] else "Enabled", target["username"])
    else:
        role = field(body, "role")
        password = field(body, "password", 128)
        username = field(body, "username").lower()
        require(
            role in (ADMIN, COL, LAB, DOCTOR) and len(password) >= 10,
            "Select a role and use at least 10 password characters.",
            422,
        )
        c.execute(
            "insert into users(username,name,role,password) values(?,?,?,?)",
            (username, field(body, "name"), role, ph.hash(password)),
        )
        event(c, u, "Staff created", username, role)
    return {"ok": True}


@app.post(V + "/facility")
def settings(body: dict, ctx=Depends(session)):
    c, u = ctx
    require(u["role"] == ADMIN)
    zone = field(body, "zone")
    require(zone in available_timezones(), "Enter a valid IANA timezone.", 422)
    c.execute("update facility set name=?,zone=?", (field(body, "name"), zone))
    event(c, u, "Settings changed")
    return {"ok": True}
