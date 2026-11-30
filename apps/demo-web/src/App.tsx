// One combined demo site: a landing switcher at "/", the real patient app at /h/{slug} and
// /s/{id} (its own QR-entry and resume routes, untouched), and the real doctor app at /doctor.
// Each app's full page load is a real browser navigation (plain <a href>), exactly like a QR
// scan or a bookmark would do it — not client-side routing — so neither app needs to know it's
// being hosted inside this shell.
import { lazy, Suspense } from "react";

const PatientApp = lazy(() => import("./entries/patientEntry"));
const DoctorApp = lazy(() => import("./entries/doctorEntry"));

function ChatIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H10l-4.5 4v-4H5.5A1.5 1.5 0 0 1 4 14.5v-9Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StethoscopeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v2a5 5 0 0 0 10 0v-1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="20" cy="12" r="1.6" fill="currentColor" />
      <circle cx="10" cy="18.5" r="2.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function BackArrowIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M11 5 5 12l6 7M5 12h14" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Landing() {
  return (
    <main className="demo-landing">
      {/* The brand sits in the ::before eyebrow (demo.css), so the heading says what the product
          does rather than repeating the name. */}
      <h1>Voice-first patient intake</h1>
      <p className="demo-landing-sub">
        Patients answer the doctor's own questions out loud, in their own language. The doctor
        opens a structured English summary — complaint, red flags, history — before the
        consultation starts.
      </p>
      <p className="demo-landing-note">
        Pick a view. Both run entirely in this browser, on the same bundled demo data — no
        server, no account, no API key.
      </p>
      <div className="demo-landing-cards">
        <a className="demo-card" href="/h/city-general">
          <h2><ChatIcon /> Patient experience →</h2>
          <p>Scripted chest-pain journey, seamless and repeatable — pick Hindi or English on the first screen, the demo follows.</p>
        </a>
        <a className="demo-card" href="/doctor">
          <h2><StethoscopeIcon /> Doctor view →</h2>
          <p>Completed intakes: captured findings, red flags, full transcript.</p>
        </a>
      </div>
    </main>
  );
}

function BackToMenu() {
  return (
    <a className="demo-back" href="/">
      <BackArrowIcon /> Demo menu
    </a>
  );
}

export function App() {
  const path = window.location.pathname;

  if (path.startsWith("/h/") || path.startsWith("/s/")) {
    return (
      <Suspense fallback={null}>
        <PatientApp />
        <BackToMenu />
      </Suspense>
    );
  }

  if (path.startsWith("/doctor")) {
    return (
      <Suspense fallback={null}>
        <DoctorApp />
        <BackToMenu />
      </Suspense>
    );
  }

  return <Landing />;
}
