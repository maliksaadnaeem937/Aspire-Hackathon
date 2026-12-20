import React, { useState } from "react";
import { CheckCircle2, Printer, ScanLine } from "lucide-react";
import Scanner from "./scanner";
import { Button } from "./ui";
import { exportLabel } from "./label";

type Order = {ref: string; test: string; kind: string; priority: string};
type Patient = {
  value: string; check: string; ref: string; name: string; age: number;
  mrn: string; pending: Order[];
};

export default function Emergency({ request, run, busy, clear, openSpecimen }: any) {
  const [patient, identify] = useState<Patient | null>(null);
  const [tube, setTube] = useState<any>(null);
  const [choice, select] = useState("");
  const [test, setTest] = useState("");
  const [kind, setKind] = useState("");
  const [confirmed, confirm] = useState(false);
  const order = patient?.pending.find(o => o.ref === choice);
  const external = choice === "external";

  function startOver() {
    clear();
    identify(null);
    setTube(null);
    select("");
    setTest("");
    setKind("");
    confirm(false);
  }

  function lookup(value: string) {
    run(async () => {
      const p = await request("/emergency/lookup", {value});
      identify({...p, value});
      select(p.pending.length ? "" : "external");
    });
  }

  async function print(s: any) {
    const record = await request("/specimens/" + s.id + "/exports", {
      action: "Print", code: s.code,
    });
    await exportLabel({...record, age: patient?.age}, "Print");
  }

  function collect() {
    if (!patient || tube || !confirmed) return;
    run(async () => {
      const s = await request("/emergency/collect", {
        check: patient.check, value: patient.value, confirmed, external,
        order: order?.ref, kind: order?.kind || kind, test: order?.test || test.trim(),
      });
      setTube(s);
      await print(s);
    });
  }

  return <div className="emergency">
    <section className="panel stack">
      <div className="row">
        <h2>1. Identify patient</h2>
        {patient && <Button variant="outline" disabled={busy} onClick={startOver}>
          <ScanLine />{tube ? "Next patient" : "Start over"}
        </Button>}
      </div>
      {patient ? (
        <div className="em-identity" aria-live="polite">
          <h2>{patient.name}</h2>
          <strong>Age {patient.age} {patient.age === 1 ? "year" : "years"}</strong>
          <p>{patient.ref} · MRN {patient.mrn}</p>
        </div>
      ) : (
        <Scanner kind="patient" barcodes submit={lookup} busy={busy} clear={clear} />
      )}
      <small>{patient ? "Check the name and MRN against the patient’s identification." :
        "Demo records only. Use a patient QR or a Code 128 barcode containing a patient ID or MRN."}</small>
    </section>
    <section className="panel stack">
      {tube ? <>
        <h2 className="actions flex"><CheckCircle2 /> Sticker ready</h2>
        <div className="em-sticker">
          <img alt="Specimen QR" src={"/api/v1/codes/" + tube.code + "/png"} />
          <div><strong>{tube.ref}</strong><p>{tube.name} · {tube.mrn}</p>
            <p>{tube.test} · {tube.kind}</p><small>{tube.order_ref} · {tube.accession}</small></div>
        </div>
        <p>Collection saved. If printing was cancelled or failed, print this same sticker again.</p>
        <div className="actions">
          <Button disabled={busy} onClick={() => run(() => print(tube))}><Printer />Print again</Button>
          <Button disabled={busy} variant="outline" onClick={() => openSpecimen(tube.id)}>Open specimen</Button>
        </div>
      </> : <>
        <h2>2. Select test</h2>
        <label>Test request
          <select disabled={!patient || busy} value={choice} onChange={e => {select(e.target.value); confirm(false);}}>
            <option value="">{patient ? "Select a pending order" : "Scan a patient first"}</option>
            {patient?.pending.map(o => <option key={o.ref} value={o.ref}>{o.test} · {o.kind} · {o.priority} · {o.ref}</option>)}
            <option value="external">External request · Urgent</option>
          </select>
        </label>
        {order && <p>{order.test} · {order.kind} · {order.priority} · {order.ref}</p>}
        {external && <>
          <div className="em-fields">
            <label>Requested test
              <input list="em-tests" value={test} maxLength={100} disabled={busy}
                placeholder="Choose or enter test" onChange={e => {setTest(e.target.value); confirm(false);}} />
              <datalist id="em-tests">{["CBC","Troponin","Glucose","Electrolytes","PT/INR"].map(t => <option key={t} value={t}/>)}</datalist>
            </label>
            <label>Specimen type
              <select value={kind} disabled={busy} onChange={e => {setKind(e.target.value); confirm(false);}}>
                <option value="">Select type</option>
                <option>Whole blood</option><option>Serum</option><option>Plasma</option>
              </select>
            </label>
          </div>
          <small>Use only for a request made outside SpecimenSafe. This records an urgent external order.</small>
        </>}
        <h2>3. Confirm and print</h2>
        <label className="check"><input type="checkbox" checked={confirmed}
          disabled={busy || !(order || (external && test.trim() && kind))}
          onChange={e => confirm(e.target.checked)} />
          I verified the patient, {external ? "external request" : "test order"} and tube, and collected this sample now.
        </label>
        <Button disabled={!confirmed || busy} onClick={collect}><Printer />Confirm & print sticker</Button>
        <small>One tube per order. Choose your label printer in the browser print dialog.</small>
      </>}
    </section>
  </div>;
}
