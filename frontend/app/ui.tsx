import { cva } from "class-variance-authority";
import * as Dialog from "@radix-ui/react-dialog";
import {
  X,
  ArrowRight,
  ShieldCheck,
  ScanLine,
  FlaskConical,
} from "lucide-react";
import React from "react";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "primary",
        outline: "outlineBtn",
        ghost: "ghost",
        destructive: "danger",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  variant,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "outline" | "ghost" | "destructive" | "default";
}) {
  return (
    <button {...props} className={buttonVariants({ variant, className })} />
  );
}
export function Modal({ title, children, close }: any) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <div className="row">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <svg width="36" height="40" viewBox="0 0 36 40" fill="none">
        <path
          d="M18 1C14 8 2 17 2 23a16 16 0 0032 0C34 17 22 8 18 1Z"
          fill="#00b69e"
        />
        <path d="M4 16q2 18 28 14A16 16 0 014 16" fill="#048490" />
        <path
          d="M18 16v14m-7-7h14"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      Specimen<span>Safe</span>
    </div>
  );
}
function Illustration() {
  return (
    <svg className="illustration" viewBox="0 0 540 300" aria-hidden>
      <defs>
        <linearGradient id="glass">
          <stop stopColor="#90d6e1" stopOpacity=".5" />
          <stop offset=".22" stopColor="#ecffff" stopOpacity=".75" />
          <stop offset=".38" stopColor="#a3f9ff" stopOpacity=".18" />
          <stop offset=".82" stopColor="#98f7ea" stopOpacity=".32" />
          <stop offset="1" stopColor="#cefaff" stopOpacity=".75" />
        </linearGradient>
        <linearGradient id="cap">
          <stop stopColor="#007883" />
          <stop offset=".35" stopColor="#62f9db" />
          <stop offset="1" stopColor="#04969b" />
        </linearGradient>
        <linearGradient id="blood">
          <stop stopColor="#ae274c" />
          <stop offset=".4" stopColor="#f26779" />
          <stop offset="1" stopColor="#871443" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#51d5d3" strokeOpacity=".28">
        <circle cx="268" cy="150" r="136" strokeDasharray="4 6" />
        <circle cx="268" cy="150" r="112" />
        <ellipse
          cx="270"
          cy="156"
          rx="238"
          ry="69"
          transform="rotate(-16 270 156)"
        />
      </g>
      {[0, 1, 2].map((n) => (
        <g
          key={n}
          transform={
            "translate(" +
            (190 + n * 80) +
            " " +
            (n === 1 ? 20 : 53) +
            ") rotate(" +
            (n * 13 - 13) +
            " 0 200)"
          }
        >
          <rect
            x="-29"
            width="58"
            height="219"
            rx="29"
            fill="url(#glass)"
            stroke="#bfefee"
          />
          <path d="M-24 97h48v92a24 24 0 01-48 0Z" fill="url(#blood)" />
          <ellipse cy="97" rx="24" ry="5" fill="#f98590" />
          <rect x="-29" y="75" width="58" height="87" rx="3" fill="#edfafa" />
          <g transform="translate(-20 88)" fill="#164457">
            {Array.from({ length: 13 }, (_, i) => (
              <rect key={i} x={i * 3} width={(i % 3) + 1} height="36" />
            ))}
          </g>
          <path d="M-18 134h36m-36 8h23" stroke="#83a7ae" strokeWidth="4" />
          <rect x="-34" width="68" height="38" rx="7" fill="url(#cap)" />
          {Array.from({ length: 14 }, (_, i) => (
            <path
              key={i}
              d={"M" + (i * 4.5 - 29) + " 5v26"}
              stroke="#006566"
              opacity=".32"
              strokeWidth="2"
            />
          ))}
          <ellipse rx="32" ry="5" cy="3" fill="#78f9e0" />
        </g>
      ))}
      <g transform="translate(330 168)">
        <circle r="34" fill="#0a3a4d" stroke="#7df7d6" strokeWidth="2" />
        <path
          d="M-14 0l10 10 19-21"
          fill="none"
          stroke="#72f0cb"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="6"
        />
      </g>
    </svg>
  );
}
export function Login({ submit, busy, error, hospital }: any) {
  const [visible, reveal] = React.useState(false);
  const [choice, pick] = React.useState("admin");
  return (
    <main className="login">
      <section>
        <Brand />
        <div className="hero">
          <Illustration />
          <h1>
            Every sample.
            <br />
            <span>One clear history.</span>
          </h1>
          <p>
            Identify patients, verify specimen labels and follow each sample
            from collection to the lab.
          </p>
        </div>
        <small>
          <ShieldCheck /> SpecimenSafe &nbsp; / &nbsp; RIC demonstration
          workspace
        </small>
      </section>
      <article>
        <form onSubmit={submit} key={choice}>
          <div className="mobileBrand">
            <Brand />
          </div>
          <small className="badge">
            <FlaskConical /> Fictional data only
          </small>
          <h1>{hospital ? "RIC Hospital portal" : "Welcome back"}</h1>
          <p>{process.env.NEXT_PUBLIC_RENDER_DEMO === "1"
            ? "Shared demo. Everyone can see these records. Use fictional details only. Records reset on restart."
            : hospital ? "Simulated hospital registration and test orders." : "Sign in to your laboratory workspace."}</p>
          <a className="link" href={hospital ? "/" : "/hospital"}>
            {hospital ? "Open SpecimenSafe" : "Open simulated hospital portal"} →
          </a>
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              defaultValue={choice}
              required
            />
          </label>
          <label>
            Password
            <input
              name="password"
              autoComplete="current-password"
              type={visible ? "text" : "password"}
              defaultValue={choice ? "DemoSafe!42" : ""}
              required
            />
          </label>
          <button type="button" className="link" aria-pressed={visible} onClick={() => reveal(!visible)}>
            {visible ? "Hide password" : "Show password"}
          </button>
          {error && <div role="alert" className="alert">{error}</div>}
          <Button disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </Button>
          <div className="demo">
            <strong>Try a demo account</strong>
            <div className="tabs">
              {["admin", "doctor", "collection", "lab"].map((v, i) => (
                <button
                  type="button"
                  className={v === choice ? "selected" : ""}
                  key={v}
                  aria-pressed={choice === v}
                  disabled={busy}
                  onClick={() => { reveal(false); pick(v); }}
                >
                  {["Admin", "Doctor", "Collection", "Lab"][i]}
                </button>
              ))}
            </div>
            <p>Choose a role to fill in the demo credentials.</p>
          </div>
        </form>
      </article>
    </main>
  );
}
