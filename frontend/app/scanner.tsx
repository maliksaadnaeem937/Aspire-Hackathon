import React, { useEffect, useRef, useState } from "react";
import { Camera, Upload, Keyboard, SwitchCamera, ScanLine } from "lucide-react";
import { Button } from "./ui";

// Browser-native detection can report multiple symbols. On other platforms
// check both halves of a sheet as well as decoding the full image.
async function checkSheet(file: File) {
  const img = await createImageBitmap(file);
  try {
    if (img.width * img.height > 20000000) throw Error();
    const Detector = (window as any).BarcodeDetector;
    if (Detector && (await Detector.getSupportedFormats()).includes("qr_code")) {
      const matches = await new Detector({ formats: ["qr_code"] }).detect(img);
      if (matches.length > 1) throw Error();
      return;
    }
    const { BinaryBitmap, HybridBinarizer, HTMLCanvasElementLuminanceSource, QRCodeReader } =
      await import("@zxing/library");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const hasCode = (x: number, y: number, width: number, height: number) => {
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(img, -x, -y, w, h);
      try {
        const source = new HTMLCanvasElementLuminanceSource(canvas);
        new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source)));
        return true;
      } catch {
        return false;
      }
    };
    if (
      (hasCode(0,0,w/2,h) && hasCode(w/2,0,w/2,h)) ||
      (hasCode(0,0,w,h/2) && hasCode(0,h/2,w,h/2))
    ) throw Error();
  } finally {
    img.close();
  }
}

export default function Scanner({ kind, submit, busy, clear }: any) {
  const [mode, modeSet] = useState(0),
    [error, err] = useState(""),
    [live, setLive] = useState(false),
    [working, setWorking] = useState(false);
  const [cameras, list] = useState<any[]>([]);
  const selected = useRef(""),
    stream = useRef<MediaStream | null>(null),
    reader = useRef<any>(null),
    epoch = useRef(0),
    running = useRef(false);
  async function stop() {
    epoch.current++;
    const r = reader.current;
    const previous = stream.current;
    stream.current = null;
    reader.current = null;
    try {
      if (r?.isScanning) await r.stop();
    } catch {
      // The library may have detached the preview during a route change.
    } finally {
      previous?.getTracks().forEach((track) => track.stop());
    }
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
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
        "html5-qrcode"
      );
      if (epoch.current !== e) return;
      const r = new Html5Qrcode("reader", {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
      });
      reader.current = r;
      if (file) {
        if (
          !["image/jpeg", "image/png"].includes(file.type) ||
          file.size > 5242880
        )
          throw Error();
        await checkSheet(file);
        if (epoch.current !== e) return;
        const value = await r.scanFile(file, false);
        if (e === epoch.current) submit(value, true);
      } else {
        let found = false;
        await r.start(
          id || { facingMode: "environment" },
          { fps: 9 },
          async (value) => {
            if (found || epoch.current !== e) return;
            found = true;
            await stop();
            submit(value, true);
          },
          () => {},
        );
        const video = document.querySelector<HTMLVideoElement>("#reader video");
        const current = video?.srcObject instanceof MediaStream ? video.srcObject : null;
        if (e !== epoch.current) {
          if (r.isScanning) await r.stop().catch(() => {});
          current?.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = current;
        setLive(true);
        selected.current = r.getRunningTrackSettings().deviceId || "";
        list(
          (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === "videoinput",
          ),
        );
      }
    } catch {
      if (e === epoch.current) {
        await stop();
        err(
          file
            ? "Use one clear QR code in a PNG or JPEG up to 5 MB."
            : "Camera unavailable. Check permissions and HTTPS, or upload an image.",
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
        <div id="reader" />
        {!live && (
          <>
            <ScanLine size={54} />
            <p>Center a {kind} QR code in the frame</p>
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
          Upload a {kind} QR image<small>PNG or JPEG up to 5 MB</small>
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
            Enter {kind} ID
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
