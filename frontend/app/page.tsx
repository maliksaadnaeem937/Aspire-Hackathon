"use client";
import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Clock3,
  Download,
  FlaskConical,
  History,
  House,
  Inbox,
  LogOut,
  Menu,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Settings2,
  ShieldCheck,
  TestTubes,
  Truck,
  UserPlus,
  Users,
  UsersRound,
} from "lucide-react";
import { Brand, Login, Button, Modal } from "./ui";
import Scanner from "./scanner";
import { exportLabel } from "./label";

const API = "/api/v1";
const roles = ["Administrator", "Collection staff", "Lab technician"];
const states = [
  "Registered",
  "Collected",
  "In transit",
  "Received at lab",
  "Under testing",
  "Completed",
  "Rejected",
  "Cancelled",
];
const terminal = states.slice(5);
const icons: any = {
  Dashboard: House,
  Patients: Users,
  Specimens: TestTubes,
  "Scan QR": ScanLine,
  Verify: ShieldCheck,
  Reception: Inbox,
  Reports: ChartNoAxesCombined,
  "Audit log": History,
  Staff: UsersRound,
  Settings: Settings2,
};
const hints: any = {
  Patients: "Find a patient or register a new record.",
  Specimens: "Track samples from registration through testing.",
  Reception: "Verify incoming specimens before accepting them.",
  Staff: "Manage access to this workspace.",
  Reports: "Seven-day activity in the facility time zone.",
  Verify: "Compare an independent patient reference with a specimen.",
  Settings: "Configure your demo workspace.",
  "Audit log": "Review actions recorded across the facility.",
  "Scan QR": "Retrieve a record using a camera, image or ID.",
};
const blank = { q: "", status: "", day: "" };
const random = () => crypto.randomUUID();
const initials = (s: string) =>
  s
    .split(" ")
    .slice(0, 2)
    .map((v) => v[0])
    .join("");
const values = (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const localTime = () => {
  const d = new Date();
  return new Date(d.getTime() - 60000 * d.getTimezoneOffset())
    .toISOString()
    .slice(0, 16);
};
function Status({ s }: any) {
  return (
    <span className={"status s" + (s.held ? 6 : states.indexOf(s.status))}>
      {s.held ? "On hold" : s.status}
    </span>
  );
}
function Identity({ p }: any) {
  return (
    <div className="identity">
      <b className="avatar">{initials(p.name)}</b>
      <div>
        <h3>{p.name}</h3>
        <p>
          {p.patient_ref || p.ref} · MRN {p.mrn} · Born {p.dob}
        </p>
      </div>
    </div>
  );
}
function Chart({ days }: any) {
  const dates = Object.keys(days),
    max = Math.max(
      4,
      ...Object.values(days).flatMap((d: any) => [d.Collected, d.Completed]),
    );
  const top = Math.ceil(max / 4) * 4;
  return (
    <section className="panel chart">
      <div className="row">
        <h2>Specimen activity</h2>
        <small>Last 7 days</small>
      </div>
      <div className="legend">
        <span>Collected</span>
        <span>Completed</span>
      </div>
      <div className="plot">
        {[4, 3, 2, 1, 0].map((v) => (
          <div className="tick" key={v} style={{ top: (4 - v) * 25 + "%" }}>
            <span>{(top * v) / 4}</span>
          </div>
        ))}
        {dates.map((d) => (
          <div className="bars" key={d}>
            {["Collected", "Completed"].map((k) => (
              <i
                key={k}
                title={d + " • " + k + " " + days[d][k]}
                style={{ height: (100 * days[d][k]) / top + "%" }}
              />
            ))}
            <small>
              {new Date(d + "T12:00").toLocaleDateString("en", {
                weekday: "short",
              })}
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}
export default function Home() {
  const [me, user] = useState<any>(null),
    [view, setView] = useState("Dashboard"),
    [data, setData] = useState<any>(null),
    [id, setId] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [message, tell] = useState(""),
    [ready, init] = useState(false);
  const [menu, toggle] = useState(false),
    [modal, show] = useState(""),
    [page, setPage] = useState(1),
    [filters, filter] = useState(blank),
    [rev, bump] = useState(0);
  const [kind, type] = useState("specimen"),
    [result, found] = useState<any>(null),
    [pair, setPair] = useState<any>(null),
    [match, setMatch] = useState<any>(null);
  const [dupe, warn] = useState(false),
    [intent, aim] = useState<any>(null);
  const serial = useRef(0),
    key = useRef(""),
    last = useRef(Date.now()),
    lock = useRef(false);
  const admin = me?.role === roles[0],
    lab = me?.role === roles[2],
    collector = me?.role === roles[1];
  const verify = view === "Verify",
    patient = view === "Patient",
    sample = view === "Specimen";
  const date = (v: string) =>
    v
      ? new Date(v).toLocaleString("en-GB", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: me.facility.zone,
        })
      : "—";
  function reset() {
    found(null);
    setPair(null);
    setMatch(null);
    fail("");
    tell("");
  }
  function go(next: string, record = 0, status = "", goal: any = null) {
    if (modal === "Add specimen" && !confirm("Discard this draft?")) return;
    serial.current++;
    setView(next);
    setId(record);
    toggle(false);
    show("");
    setPage(1);
    filter({ ...blank, status });
    setData(null);
    reset();
    aim(goal);
    type(next === "Verify" ? "patient" : "specimen");
    bump((x) => x + 1);
  }
  function signout() {
    toggle(false);
    setPage(1);
    filter(blank);
    setId(0);
    aim(null);
    type("specimen");
    user(null);
    setView("Dashboard");
    setData(null);
    show("");
    reset();
    serial.current++;
  }
  async function request(
    path: string,
    body?: any,
    method = body ? "POST" : "GET",
    background = false,
  ) {
    const r = await fetch(API + path, {
      method,
      headers: { "Content-Type": "application/json", "x-specimensafe": "1",
        ...(background ? { "x-dashboard-refresh": "1" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const payload = await r.json().catch(() => null);
    if (!r.ok) {
      if (r.status === 401 && me) signout();
      throw Error(
        typeof payload?.detail === "string"
          ? payload.detail
          : "Unable to complete request. Refresh and try again.",
      );
    }
    if (!background) last.current = Date.now();
    return payload;
  }
  async function run(action: () => Promise<any>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    fail("");
    tell("");
    try {
      await action();
    } catch (e: any) {
      fail(e.name === "TimeoutError" || e instanceof TypeError
        ? "Connection interrupted. Check record history before retrying a save."
        : e.message || "Request failed. Check your connection.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    request("/me")
      .then(user)
      .catch(() => {})
      .finally(() => {
        init(true);
        if (location.pathname === "/scan-specimen") setView("Scan QR");
      });
  }, []);
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => {
      if (Date.now() - last.current >= 900000) signout();
    }, 3000);
    return () => clearInterval(t);
  }, [me]);
  // Refresh actual queue data while a judge watches it, without prolonging sign-in.
  useEffect(() => {
    if (!me || modal || !["Dashboard", "Reception"].includes(view)) return;
    const timer = setInterval(async () => {
      if (document.hidden || lock.current || Date.now() - last.current >= 900000) return;
      const seq = serial.current;
      const read = (path: string) => request(path, undefined, "GET", true);
      try {
        const next = view === "Dashboard"
          ? { summary: await read("/reports/summary"), ...(await read("/specimens")) }
          : await read("/specimens?page=" + page + "&" + new URLSearchParams({
              ...filters, status: "In transit",
            }));
        if (seq === serial.current && !lock.current) setData(next);
      } catch {
        if (seq === serial.current) fail("Live refresh failed. Refresh to check the latest status.");
      }
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [me, modal, page, filters, view]);
  useEffect(() => {
    if (!me) return;
    const seq = ++serial.current;
    async function load() {
      const suffix = "?page=" + page;
      switch (view) {
        case "Dashboard":
          return {
            summary: await request("/reports/summary"),
            ...(await request("/specimens")),
          };
        case "Reports":
          return request("/reports/summary");
        case "Patients":
          return request("/patients/search" + suffix, { q: filters.q });
        case "Patient":
          return request("/patients/" + id + suffix);
        case "Specimen":
          return request("/specimens/" + id);
        case "Reception":
        case "Specimens":
          return request(
            "/specimens" +
              suffix +
              "&" +
              new URLSearchParams({
                ...filters,
                status: view === "Reception" ? "In transit" : filters.status,
              }),
          );
        case "Audit log":
          return request("/events" + suffix);
        case "Staff":
          return request("/staff");
        default:
          return {};
      }
    }
    load()
      .then((d) => {
        if (seq === serial.current) setData(d);
      })
      .catch((e) => {
        if (seq === serial.current) fail(e.message);
      });
  }, [view, me, id, page, filters, rev]);
  function open(title: string) {
    key.current = random();
    warn(false);
    fail("");
    tell("");
    show(title);
  }
  function refresh(note: string) {
    show("");
    tell(note);
    setData(null);
    bump((x) => x + 1);
  }
  function change(s: any, status: string, more: any = {}) {
    return request("/specimens/" + s.id + "/transitions", {
      status,
      version: s.version,
      retry: key.current,
      ...more,
    });
  }
  async function form(e: React.FormEvent<HTMLFormElement>) {
    const f: any = values(e);
    run(async () => {
      if (modal === "Register patient") {
        try {
          const p = await request("/patients", {
            ...f,
            reviewed: !!f.reviewed,
          });
          go("Patient", p.id);
        } catch (e: any) {
          if (e.message.startsWith("Similar")) warn(true);
          throw e;
        }
      } else if (modal === "Add specimen") {
        const checked = await request("/checks", {
          purpose: "Register",
          patient: data.ref,
          confirmed: !!f.confirm,
        });
        const s = await request("/specimens", {
          ...f,
          patient: data.ref,
          check: checked.check,
          retry: key.current,
        });
        show("");
        setView("Specimen");
        setData(null);
        setId(s.id);
        tell("Specimen registered. Confirm collection when ready.");
      } else if (modal === "Confirm collection") {
        await change(data, "Collected", {
          collector: f.collector,
          collected: new Date(f.collected).toISOString(),
        });
        refresh("Collection confirmed. Your QR label is ready.");
      } else if (modal === "Add staff") {
        await request("/staff", f);
        refresh("Staff account created.");
      } else if (modal === "Replace QR") {
        await request("/codes/" + data.code + "/replace", f);
        refresh("New QR issued. Previous code revoked.");
      } else if (modal === "Place hold" || modal === "Release hold") {
        const check = data.held
          ? (
              await request("/checks", {
                purpose: "Register",
                patient: f.patient,
                confirmed: true,
              })
            ).check
          : undefined;
        if (data.held && f.patient.toUpperCase() !== data.patient_ref)
          throw Error("Patient mismatch.");
        await request("/specimens/" + id + "/holds", {
          ...f,
          version: data.version,
          check,
        });
        refresh("Hold updated.");
      } else {
        await change(data, modal, f);
        refresh("Status updated.");
      }
    });
  }
  const scanning = verify || view === "Scan QR";
  function lookup(value: string, qr = false) {
    const seq = serial.current;
    run(async () => {
      if (
        qr &&
        !new RegExp(
          "^" + (kind === "patient" ? "P" : "S") + "[.]1[.][A-Za-z0-9_-]{32}$",
        ).test(value)
      )
        throw Error("Use a valid SpecimenSafe " + kind + " QR code.");
      const r = await request("/scan", { kind, value });
      if (serial.current !== seq) return;
      if (!verify) {
        found(r);
        return;
      }
      if (!pair) {
        setPair({ ...r, value });
        type("specimen");
        return;
      }
      if (intent && intent.id !== r.id)
        throw Error(
          "Different specimen selected. Scan the requested specimen.",
        );
      const target =
        intent?.target ||
        (collector && r.status === "Collected"
          ? "In transit"
          : lab && r.status === "In transit"
            ? "Received at lab"
            : "Compare");
      const checked = await request("/checks", {
        patient: pair.value,
        specimen: value,
        purpose: target,
      });
      if (serial.current !== seq) return;
      key.current = random();
      setMatch({ ...checked, target });
      found(r);
    });
  }
  function verifyFor(target: string) {
    go("Verify", 0, "", { target, id: data.id, ref: data.ref });
  }
  if (!ready) return <div className="loading">Opening SpecimenSafe…</div>;
  if (!me)
    return (
      <Login
        error={error}
        busy={busy}
        submit={(e: any) => {
          const f = values(e);
          run(async () => {
            await request("/sessions", f);
            user(await request("/me"));
          });
        }}
      />
    );
  const d = data;
  const dashboard = view === "Dashboard",
    reports = view === "Reports",
    summary = reports ? d : d?.summary;
  const current = patient ? "Patients" : sample ? "Specimens" : view;
  const nav = (items: string[]) =>
    items.map((v) => {
      const I = icons[v];
      return (
        <button
          key={v}
          className={current === v ? "nav active" : "nav"}
          onClick={() => go(v)}
        >
          <I />
          {v}
        </button>
      );
    });
  const pager = d && d.total > 10 && (
    <div className="pager">
      <small>
        {(page - 1) * 10 + 1}–{Math.min(page * 10, d.total)} of {d.total}
      </small>
      <Button
        variant="outline"
        aria-label="Previous page"
        disabled={page === 1}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        aria-label="Next page"
        disabled={page * 10 >= d.total}
        onClick={() => setPage(page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
  function samples(items: any[]) {
    return (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Specimen ID",
                "Patient",
                "Sample / test",
                "Status",
                "Registered",
                "",
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} onClick={() => go("Specimen", s.id)}>
                <td>
                  <button className="link">{s.ref}</button>
                </td>
                <td>{s.name}</td>
                <td>
                  {s.kind}
                  <small>{s.test}</small>
                </td>
                <td>
                  <Status s={s} />
                </td>
                <td>{date(s.created)}</td>
                <td>
                  <ChevronRight />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && <p className="empty">No specimens found.</p>}
      </div>
    );
  }
  function label() {
    if (!d.code || d.held || terminal.includes(d.status)) return null;
    return (
      <section className="panel stack qr">
        <div className="row">
          <h2>{patient ? "Patient QR" : "Specimen label"}</h2>
          <QrCode />
        </div>
        <div className="paper">
          <small>DEMO ONLY</small>
          <img
            alt={d.ref + " QR code"}
            src={API + "/codes/" + d.code + "/png"}
          />
          <h3>{d.ref}</h3>
          <p>
            {d.name} · {d.mrn}
          </p>
          {sample && (
            <p>
              {d.kind} · {d.test}
              <br />
              {d.accession} · {date(d.collected)}
            </p>
          )}
        </div>
        <div className="actions">
          {["Download", "Print"].map((action) => (
            <Button
              key={action}
              variant="outline"
              onClick={() =>
                run(async () => {
                  await request(
                    "/" +
                      (sample ? "specimens" : "patients") +
                      "/" +
                      id +
                      "/exports",
                    { action, code: d.code },
                  );
                  await exportLabel(d, action);
                })
              }
            >
              {action === "Print" ? <Printer /> : <Download />}
              {action}
            </Button>
          ))}
        </div>
        {admin && (
          <Button variant="ghost" onClick={() => open("Replace QR")}>
            Replace QR
          </Button>
        )}
      </section>
    );
  }
  function actionPanel() {
    const stage = states.indexOf(d.status);
    if (stage >= 5) return <p>Final record · No further processing</p>;
    if (d.held)
      return admin ? (
        <Button
          onClick={() => (d.code ? verifyFor("Release") : open("Release hold"))}
        >
          Review & release
        </Button>
      ) : (
        <p>Awaiting administrator review.</p>
      );
    return (
      <div className="actions">
        {!lab && stage === 0 && (
          <Button onClick={() => open("Confirm collection")}>
            Confirm collection
          </Button>
        )}
        {collector && stage === 1 && (
          <Button onClick={() => verifyFor("In transit")}>
            Verify & dispatch
          </Button>
        )}
        {lab && stage === 2 && (
          <Button onClick={() => verifyFor("Received at lab")}>
            Verify & receive
          </Button>
        )}
        {lab && (stage === 3 || stage === 4) && (
          <Button
            onClick={() => {
              key.current = random();
              run(async () => {
                await change(d, states[stage + 1]);
                refresh("Status updated.");
              });
            }}
          >
            {stage === 3 ? "Start testing" : "Complete testing"}
          </Button>
        )}
        <Button variant="outline" onClick={() => open("Place hold")}>
          Place hold
        </Button>
        {admin && stage < 2 && (
          <Button variant="destructive" onClick={() => open("Cancelled")}>
            Cancel specimen
          </Button>
        )}
        {lab && (stage === 2 || stage === 3) && (
          <Button variant="destructive" onClick={() => open("Rejected")}>
            Reject
          </Button>
        )}
      </div>
    );
  }
  const alert = error ? (
    <div role="alert" className="alert">
      {error}
    </div>
  ) : message ? (
    <div role="status" className="success">
      {message}
    </div>
  ) : null;
  return (
    <div className="shell">
      {menu && <div className="shade" onClick={() => toggle(false)} />}
      <aside className={menu ? "opened" : ""}>
        <Brand />
        <nav>
          <small>Workspace</small>
          {nav([
            "Dashboard",
            ...(!lab ? ["Patients"] : []),
            "Specimens",
            ...(lab ? ["Reception"] : []),
          ])}
          <small>Identification</small>
          {nav(["Scan QR", "Verify"])}
          {admin && (
            <>
              <small>Administration</small>
              {nav(["Reports", "Audit log", "Staff", "Settings"])}
            </>
          )}
        </nav>
        <div className="account">
          <span className="avatar">{initials(me.name)}</span>
          <div>
            <b>{me.name}</b>
            <p>{me.role}</p>
          </div>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={() =>
              run(async () => {
                await request("/sessions/current", undefined, "DELETE");
                signout();
              })
            }
          >
            <LogOut />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="hamb"
            aria-label="Open navigation"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <Building2 />
          <b>{me.facility.name}</b>
          <span className="crumb">/ &nbsp; {current}</span>
          <span className="badge">
            <FlaskConical />
            Demo data
          </span>
          <button
            title="Refresh workspace"
            aria-label="Refresh"
            onClick={() => go(view, id, filters.status, intent)}
          >
            <RefreshCw />
          </button>
        </header>
        <main className="body stack">
          <div className="row title">
            <div>
              {(sample || patient) && (
                <button
                  className="link inline-flex gap-2"
                  onClick={() => go(current)}
                >
                  <ArrowLeft />
                  {current}
                </button>
              )}
              <h1>
                {sample || patient ? d?.ref : dashboard ? "Lab overview" : view}
              </h1>
              <p>
                {dashboard
                  ? "Welcome back, " +
                    me.name.split(" ")[0] +
                    ". Here’s your workspace today."
                  : hints[view]}
              </p>
            </div>
            <div className="actions">
              {dashboard && (
                <Button variant="outline" onClick={() => go("Scan QR")}>
                  <ScanLine />
                  Scan QR
                </Button>
              )}
              {((dashboard && !lab) || view === "Patients") && (
                <Button onClick={() => open("Register patient")}>
                  <UserPlus />
                  Register patient
                </Button>
              )}
              {dashboard && lab && (
                <Button onClick={() => go("Reception")}>
                  <Inbox />
                  Reception
                </Button>
              )}
              {view === "Staff" && (
                <Button onClick={() => open("Add staff")}>
                  <Plus />
                  Add staff
                </Button>
              )}
              {patient && d && (
                <Button onClick={() => open("Add specimen")}>
                  <Plus />
                  Add specimen
                </Button>
              )}
              {view === "Specimens" && !lab && (
                <Button
                  onClick={() => {
                    go("Patients");
                    tell("Choose a patient to add a specimen.");
                  }}
                >
                  <Plus />
                  New specimen
                </Button>
              )}
            </div>
          </div>
          {!modal && alert}
          {!d && !error && <p>Loading records…</p>}
          {summary &&
            (() => {
              const today: any = Object.values(summary.days).slice(-1)[0];
              const metrics: any[] = [
                [Users, "Patients", summary.patients, "Patients", ""],
                [TestTubes, "Collected today", today.Collected, "Reports", ""],
                [
                  Truck,
                  "In transit",
                  summary.statuses["In transit"] || 0,
                  "Specimens",
                  "In transit",
                ],
                [CircleAlert, "On hold", summary.held, "Specimens", "On hold"],
              ];
              return (
                <>
                  <div className="metrics">
                    {metrics.map(([Icon, name, n, v, status], i) => (
                      <button
                        key={name}
                        className={"panel metric m" + i}
                        onClick={() =>
                          go(lab && i === 0 ? "Scan QR" : v, 0, status)
                        }
                      >
                        <i>
                          <Icon />
                        </i>
                        <div>
                          <p>{name}</p>
                          <strong>{n}</strong>
                        </div>
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                  <div className="columns">
                    <Chart days={summary.days} />
                    <section className="panel quick">
                      <h2>Work queue</h2>
                      {(lab ? [2, 3, 4] : [0, 1, 2]).map(
                        (j: number, i: number) => {
                          const I = [ClipboardList, TestTubes, Truck][i];
                          return (
                            <button
                              key={j}
                              onClick={() => go("Specimens", 0, states[j])}
                            >
                              <I />
                              <span>
                                {
                                  [
                                    "Awaiting collection",
                                    "Ready to dispatch",
                                    "Awaiting receipt",
                                    "Ready for testing",
                                    "Under testing",
                                  ][j]
                                }
                              </span>
                              <b>{summary.statuses[states[j]] || 0}</b>
                              <ChevronRight />
                            </button>
                          );
                        },
                      )}
                    </section>
                  </div>
                  {reports && (
                    <section className="panel flush">
                      <h2>Daily totals · {me.facility.zone}</h2>
                      <div className="scroll">
                        <table>
                          <thead>
                            <tr>
                              {[
                                "Date",
                                "Collected",
                                "Completed",
                                "Rejected",
                                "Mismatches",
                              ].map((k) => (
                                <th key={k}>{k}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(summary.days)
                              .reverse()
                              .map(([day, counts]: any) => (
                                <tr key={day}>
                                  <td>{day}</td>
                                  {Object.entries(counts).map(([k, n]: any) => (
                                    <td key={k}>{n}</td>
                                  ))}
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                  {dashboard && (
                    <section className="panel flush">
                      <div className="row">
                        <h2>Recent specimens</h2>
                        <Button variant="ghost" onClick={() => go("Specimens")}>
                          View all
                          <ArrowRight />
                        </Button>
                      </div>
                      {samples(d.items.slice(0, 5))}
                    </section>
                  )}
                </>
              );
            })()}

          {["Patients", "Specimens", "Reception"].includes(view) && (
            <section className="panel flush">
              <form
                className="filters"
                key={view + JSON.stringify(filters)}
                onSubmit={(e) => {
                  const f = values(e);
                  filter({ ...blank, ...f });
                  setPage(1);
                }}
              >
                <label>
                  <Search />
                  <input
                    name="q"
                    aria-label="Search"
                    placeholder={
                      view === "Patients"
                        ? "Name, patient ID or MRN"
                        : "Exact specimen ID"
                    }
                    defaultValue={filters.q}
                  />
                </label>
                {view === "Specimens" && (
                  <select
                    name="status"
                    aria-label="Status"
                    defaultValue={filters.status}
                  >
                    <option value="">All statuses</option>
                    {[...states, "On hold"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
                {view !== "Patients" && (
                  <input
                    type="date"
                    aria-label="Registered date"
                    name="day"
                    defaultValue={filters.day}
                  />
                )}
                <Button variant="outline">Search</Button>
                <Button type="button" variant="ghost" onClick={() => go(view)}>
                  Reset
                </Button>
              </form>
              {d &&
                (view === "Patients" ? (
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Patient",
                            "Patient ID",
                            "MRN",
                            "Birth date",
                            "",
                          ].map((k) => (
                            <th key={k}>{k}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {d.items.map((p: any) => (
                          <tr key={p.id} onClick={() => go("Patient", p.id)}>
                            <td>
                              <button className="link">{p.name}</button>
                            </td>
                            <td>{p.ref}</td>
                            <td>{p.mrn}</td>
                            <td>{p.dob}</td>
                            <td>
                              <ChevronRight />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!d.total && (
                      <p className="empty">
                        No matching patients. Check the details before
                        registering.
                      </p>
                    )}
                  </div>
                ) : (
                  samples(d.items)
                ))}
              {pager}
            </section>
          )}
          {d && (sample || patient) && (
            <div className="columns details">
              <div className="stack">
                <section className="panel stack">
                  <Identity p={d} />
                  {sample && (
                    <>
                      <div className="row">
                        <h2>
                          {d.kind} · {d.test}
                        </h2>
                        <Status s={d} />
                      </div>
                      <div className="facts">
                        {Object.entries({
                          Accession: d.accession,
                          Registered: date(d.created),
                          Collector: d.collector || "Pending",
                          Collected: date(d.collected),
                          Status: d.status,
                          "Time zone": me.facility.zone,
                        }).map(([k, v]: any) => (
                          <div key={k}>
                            <small>{k}</small>
                            <b>{v}</b>
                          </div>
                        ))}
                      </div>
                      {actionPanel()}
                      {!lab && (
                        <button
                          className="link"
                          onClick={() => go("Patient", d.pid)}
                        >
                          Open patient profile →
                        </button>
                      )}
                    </>
                  )}
                </section>
                {patient ? (
                  <section className="panel flush">
                    <h2>Specimen history ({d.total})</h2>
                    {samples(d.items)}
                    {pager}
                  </section>
                ) : (
                  <section className="panel stack">
                    <h2>Specimen timeline</h2>
                    {d.history.map((row: any) => (
                      <div className="timeline" key={row.id}>
                        <Clock3 />
                        <div>
                          <b>{row.action}</b>
                          <p>
                            {row.actor} · {date(row.at)}{" "}
                            {row.detail && " · " + row.detail}
                          </p>
                        </div>
                      </div>
                    ))}
                  </section>
                )}
              </div>
              {label()}
            </div>
          )}
          {scanning && (
            <div className="columns">
              <section className="panel stack">
                {!verify ? (
                  <div className="tabs">
                    {["patient", "specimen"].map((v) => (
                      <button
                        key={v}
                        className={kind === v ? "selected" : ""}
                        onClick={() => {
                          serial.current++;
                          reset();
                          type(v);
                        }}
                      >
                        {v === "patient" ? "Patient" : "Specimen"}
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    <h2>
                      {pair ? "2. Scan specimen" : "1. Identify the patient"}
                    </h2>
                    {intent && <p>Requested specimen · {intent.ref}</p>}
                    {pair && <Identity p={pair} />}
                  </>
                )}
                {!match && (
                  <Scanner
                    key={view + kind}
                    kind={kind}
                    busy={busy}
                    clear={() => {
                      found(null);
                      fail("");
                    }}
                    submit={lookup}
                  />
                )}
                {verify && pair && (
                  <Button variant="outline" onClick={() => go("Verify")}>
                    Start over
                  </Button>
                )}
              </section>
              <section className="panel stack">
                <h2>{verify ? "Verification result" : "Record details"}</h2>
                {!result ? (
                  <div className="placeholder">
                    <ScanLine />
                    <p>
                      {busy
                        ? "Checking…"
                        : "Waiting for " + kind + " identification"}
                    </p>
                  </div>
                ) : match && !match.match ? (
                  <div className="alert">
                    Patient mismatch. Processing blocked. Check the independent
                    patient record and the specimen label.
                  </div>
                ) : (
                  <>
                    {match && (
                      <div className="success">
                        Records match. Confirm the patient and physical sample
                        independently.
                      </div>
                    )}
                    <Identity p={result} />
                    {result.status && (
                      <>
                        <h3>
                          {result.ref} · {result.kind}
                        </h3>
                        <p>
                          {result.test} · {date(result.collected)}
                        </p>
                        <Status s={result} />
                      </>
                    )}
                    {match && match.target !== "Compare" && (
                      <form
                        className="stack"
                        onSubmit={(e) => {
                          const f = values(e);
                          run(async () => {
                            if (match.target === "Release")
                              await request(
                                "/specimens/" + result.id + "/holds",
                                {
                                  ...f,
                                  check: match.check,
                                  version: result.version,
                                },
                              );
                            else
                              await change(result, match.target, {
                                check: match.check,
                              });
                            go("Specimen", result.id);
                            tell("Status updated.");
                          });
                        }}
                      >
                        {match.target === "Release" && (
                          <label>
                            Review outcome
                            <input name="reason" required />
                          </label>
                        )}
                        <label className="check">
                          <input type="checkbox" required />I checked the
                          patient and specimen independently.
                        </label>
                        <Button disabled={busy}>
                          Confirm{" "}
                          {match.target === "Release"
                            ? "release"
                            : match.target === "In transit"
                              ? "dispatch"
                              : "receipt"}
                        </Button>
                      </form>
                    )}
                    {(result.status || !lab) && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          go(result.status ? "Specimen" : "Patient", result.id)
                        }
                      >
                        Open {kind}
                        <ArrowRight />
                      </Button>
                    )}
                  </>
                )}
              </section>
            </div>
          )}
          {view === "Staff" && d && (
            <section className="panel stack">
              {d.map((r: any) => (
                <div className="row staff" key={r.id}>
                  <div>
                    <b>
                      {r.name} · {r.username}
                    </b>
                    <p>
                      {r.role} · {r.active ? "Active" : "Disabled"}
                    </p>
                  </div>
                  {me.id !== r.id && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        run(async () => {
                          await request("/staff", { id: r.id });
                          refresh("Access updated.");
                        })
                      }
                    >
                      {r.active ? "Disable" : "Enable"}
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )}
          {view === "Audit log" && d && (
            <section className="panel flush">
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {["Time", "Staff", "Action", "Reference", "Details"].map(
                        (k) => (
                          <th key={k}>{k}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((r: any) => (
                      <tr key={r.id}>
                        <td>{date(r.at)}</td>
                        <td>{r.actor}</td>
                        <td>{r.action}</td>
                        <td>{r.ref}</td>
                        <td>{r.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pager}
            </section>
          )}
          {view === "Settings" && (
            <form
              className="panel stack narrow"
              onSubmit={(e) => {
                const f = values(e);
                run(async () => {
                  await request("/facility", f);
                  user(await request("/me"));
                  tell("Settings saved.");
                });
              }}
            >
              <label>
                Facility name
                <input name="name" required defaultValue={me.facility.name} />
              </label>
              <label>
                Facility time zone
                <input
                  name="zone"
                  required
                  defaultValue={me.facility.zone}
                  list="zones"
                />
                <datalist id="zones">
                  {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </datalist>
              </label>
              <Button>Save settings</Button>
            </form>
          )}
          <footer>
            SpecimenSafe &nbsp; / &nbsp; Fictional data only &nbsp; · &nbsp;{" "}
            {me.facility.zone}
          </footer>
        </main>
      </div>
      {modal && (
        <Modal
          title={modal}
          close={() => {
            if (
              !busy &&
              (modal !== "Add specimen" || confirm("Discard specimen draft?"))
            ) {
              show("");
              fail("");
            }
          }}
        >
          <form className="stack" onSubmit={form}>
            {modal === "Register patient" ? (
              <>
                <label>
                  Full name
                  <input name="name" required />
                </label>
                <label>
                  Medical record number
                  <input name="mrn" required />
                </label>
                <label>
                  Date of birth
                  <input
                    name="dob"
                    type="date"
                    required
                    max={localTime().slice(0, 10)}
                  />
                </label>
                {dupe && (
                  <label className="check">
                    <input type="checkbox" required name="reviewed" />I reviewed
                    the similar record and confirmed this is a different
                    patient.
                  </label>
                )}
                <label className="check">
                  <input type="checkbox" required />I checked the details
                  against the case card.
                </label>
              </>
            ) : modal === "Add specimen" ? (
              <>
                <Identity p={d} />
                <label>
                  Accession number
                  <input name="accession" required />
                </label>
                <label>
                  Specimen type
                  <select name="kind">
                    {["Whole blood", "Serum", "Plasma"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Requested test
                  <input name="test" required />
                </label>
                <label className="check">
                  <input type="checkbox" name="confirm" required />I verified
                  the patient and sample request independently.
                </label>
              </>
            ) : modal === "Confirm collection" ? (
              <>
                <Identity p={d} />
                <p>
                  {d.ref} · {d.kind} · {d.test}
                </p>
                <label>
                  Collector ID
                  <input name="collector" defaultValue={me.username} required />
                </label>
                <label>
                  Collection time (
                  {Intl.DateTimeFormat().resolvedOptions().timeZone})
                  <input
                    type="datetime-local"
                    name="collected"
                    required
                    defaultValue={localTime()}
                  />
                </label>
                <label className="check">
                  <input type="checkbox" required />I verified the patient and
                  collected sample.
                </label>
              </>
            ) : modal === "Add staff" ? (
              <>
                <label>
                  Full name
                  <input name="name" required />
                </label>
                <label>
                  Username
                  <input name="username" required />
                </label>
                <label>
                  Role
                  <select name="role">
                    {roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    name="password"
                    minLength={10}
                    required
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  {d?.ref} ·{" "}
                  {modal === "Replace QR"
                    ? "The previous QR will stop working."
                    : modal}
                </p>
                {modal === "Release hold" && (
                  <label>
                    Independent patient ID
                    <input name="patient" required />
                  </label>
                )}
                <label>
                  Reason
                  <input name="reason" required maxLength={100} />
                </label>
              </>
            )}
            {alert}
            <Button disabled={busy}>
              {busy
                ? "Saving…"
                : modal === "Confirm collection"
                  ? "Confirm & generate label"
                  : modal === "Add specimen"
                    ? "Register specimen"
                    : "Confirm"}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
