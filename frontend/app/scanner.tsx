import React, { useEffect, useRef, useState } from "react";
import { Camera, Upload, Keyboard, SwitchCamera, ScanLine } from "lucide-react";
import { Button } from "./ui";

// Read from source pixels rather than the CSS-scaled preview.
async function decoder(barcodes = false) {
  const { BinaryBitmap, DecodeHintType, HybridBinarizer, HTMLCanvasElementLuminanceSource, QRCodeReader, Code128Reader } =
    await import("@zxing/library");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", {willReadFrequently:true})!;
  const reader = new QRCodeReader();
  const linear = barcodes ? new Code128Reader() : null;
  const hints = new Map([[DecodeHintType.TRY_HARDER, true]]);
  const pure = new Map([[DecodeHintType.PURE_BARCODE, true]]);
  return (image: HTMLVideoElement | HTMLImageElement, w: number, h: number,
          x = 0, y = 0, width = w, height = h) => {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, -x, -y, w, h);
    const bitmap = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
    try {
      return reader.decode(bitmap, hints).getText();
    } catch {
      // A tightly cropped, straight-on QR can have too little margin for finder detection.
      try { return reader.decode(bitmap, pure).getText(); } catch {
        try { return linear?.decode(bitmap)?.getText(); } catch { return undefined; }
      }
    }
  };
}

async function readImage(file: File, barcodes = false) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    if (img.naturalWidth * img.naturalHeight > 20000000) throw Error();
    const Detector = (window as any).BarcodeDetector;
    let native: string | undefined;
    if (Detector) {
      let matches;
      try {
        matches = await new Detector({ formats: barcodes ? ["qr_code","code_128"] : ["qr_code"] }).detect(img);
      } catch {
        // Some browsers expose BarcodeDetector without QR support.
      }
      if (matches?.length > 1) throw Error();
      native = matches?.[0]?.rawValue;
    }
    const decode = await decoder(barcodes);
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const read = (x: number, y: number, width: number, height: number) =>
      decode(img, w, h, x, y, width, height);
    // A downloaded label has the QR on the left. Reject sheets even if
    // both halves contain copies of the same code.
    const left = read(0, 0, w / 2, h);
    const right = read(w / 2, 0, w / 2, h);
    const top = read(0, 0, w, h / 2);
    const bottom = read(0, h / 2, w, h / 2);
    // A horizontal barcode can be decoded on every row through the bars.
    if ((left && right) || (top && bottom && !(barcodes && top === bottom && read(0,0,w,h) === top))) throw Error();
    // The printable label's text starts before the midpoint. Exclude the
    // first letters so PURE_BARCODE sees only the square and its margin.
    const label = w > h ? read(0, 0, Math.floor(w * 0.44), Math.min(h, Math.floor(w * 0.44))) : undefined;
    const hits = new Set([native, read(0, 0, w, h), label, left, right, top, bottom].filter(Boolean));
    if (hits.size !== 1) throw Error();
    return [...hits][0]!;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

export default function Scanner({ kind, autoDetect, submit, busy, clear, barcodes = false }: any) {
  const target = autoDetect ? "patient or specimen" : kind;
  const [mode, modeSet] = useState(0),
    [error, err] = useState(""),
    [live, setLive] = useState(false),
    [working, setWorking] = useState(false);
  const [cameras, list] = useState<any[]>([]);
  const selected = useRef(""),
    stream = useRef<MediaStream | null>(null),
    preview = useRef<HTMLVideoElement>(null),
    timer = useRef<number | undefined>(undefined),
    epoch = useRef(0),
    running = useRef(false);
  async function stop() {
    epoch.current++;
    window.clearTimeout(timer.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (preview.current) preview.current.srcObject = null;
    setLive(false);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, []);
  async function process(file?: File, id?: string) {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    err("");
    clear();
    await stop();
    const e = epoch.current;
    try {
      if (file) {
        if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5242880)
          throw Error();
        const value = await readImage(file, barcodes);
        if (e === epoch.current) submit(value, true);
        return;
      }
      const current = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: "environment" } }),
          width: { ideal: 1280 }, height: { ideal: 720 },
        },
        audio: false,
      });
      const video = preview.current;
      if (!video || e !== epoch.current) {
        current.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = current;
      video.srcObject = current;
      const [decode] = await Promise.all([decoder(barcodes), video.play()]);
      if (epoch.current !== e) return;
      setLive(true);
      selected.current = current.getVideoTracks()[0]?.getSettings().deviceId || id || "";
      let frame = 0;
      const scan = () => {
        if (epoch.current !== e) return;
        if (video.readyState >= 2 && video.videoWidth) {
          const scale = Math.min(1, (frame++ % 2 ? 720 : 1280) / Math.max(video.videoWidth, video.videoHeight));
          const value = decode(video, Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
          if (value) {
            stop();
            submit(value, true);
            return;
          }
        }
        timer.current = window.setTimeout(scan, 140);
      };
      scan();
      const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
      if (epoch.current === e)
        list(devices?.filter(d => d.kind === "videoinput") ?? []);
    } catch (cause: any) {
      if (e === epoch.current) {
        await stop();
        err(
          file
            ? barcodes ? "Upload one clear patient QR or horizontal Code 128 barcode as PNG or JPEG, up to 5 MB and 20 megapixels." : "Use one clear QR code in a PNG or JPEG up to 5 MB and 20 megapixels. Try the original download or crop around the QR with its white border."
            : /NotAllowed|permission denied/i.test(String(cause))
              ? "Camera unavailable. Allow camera access in site settings, then try again or choose Upload."
              : "Camera unavailable. Close other camera apps and open this site in an HTTPS browser, or choose Upload.",
        );
      }
    } finally {
      running.current = false;
      setWorking(false);
    }
  }
  return (
    <div className="stack">
      <div className="tabs">
        {[Camera, Upload, Keyboard].map((Icon, i) => (
          <button
            key={i}
            type="button"
            className={mode === i ? "selected" : ""}
            onClick={() => {
              stop();
              clear();
              err("");
              modeSet(i);
            }}
          >
            <Icon />
            {["Camera", "Upload", "Manual"][i]}
          </button>
        ))}
      </div>
      <div className={mode === 0 ? "preview" : "hidden"}>
        <video id="reader" ref={preview} muted playsInline className={live ? "" : "hidden"} />
        {!live && (
          <>
            <ScanLine size={54} />
            <p>{barcodes ? "Center one patient QR or horizontal Code 128 barcode" : "Center a " + target + " QR code in the frame"}</p>
          </>
        )}{" "}
        {live && <i />}
      </div>
      {mode === 0 ? (
        <div className="actions">
          <Button
            disabled={busy || working}
            onClick={() => (live ? stop() : process())}
          >
            <Camera />
            {live ? "Stop scanning" : working ? "Starting…" : "Start scanning"}
          </Button>
          {live && cameras.length > 1 && (
            <Button
              variant="outline"
              onClick={() =>
                process(
                  undefined,
                  cameras[
                    (cameras.findIndex((d) => d.deviceId === selected.current) +
                      1) %
                      cameras.length
                  ].deviceId,
                )
              }
            >
              <SwitchCamera />
              Switch
            </Button>
          )}
        </div>
      ) : mode === 1 ? (
        <label className="drop">
          <Upload />
          {working ? "Reading…" : barcodes ? "Upload a patient barcode or QR" : "Upload a " + target + " QR image"}
          <small>PNG or JPEG up to 5 MB</small>
          <input
            type="file"
            disabled={busy || working}
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) process(f);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            clear();
            submit(new FormData(e.currentTarget).get("value"));
          }}
        >
          <label>
            Enter {kind} ID{barcodes && " or MRN"}
            <input
              name="value"
              placeholder={kind === "patient" ? "PAT-000001" : "SPC-000001"}
              required
            />
          </label>
          <Button disabled={busy}>Find {kind}</Button>
        </form>
      )}
      {error && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
    </div>
  );
}
