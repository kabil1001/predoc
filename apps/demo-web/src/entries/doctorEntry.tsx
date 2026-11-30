// Reuses the real doctor app's source unmodified (apps/doctor-web), lazy-loaded for the same
// reason as patientEntry.tsx: only one of the two apps' stylesheets is ever in the DOM at once.
//
// The one demo-only addition is the seed below: on a fresh browser the doctor view would
// otherwise open empty, because there is no backend and completed intakes live in this browser's
// localStorage. It runs at import time — before <App/> mounts and does its first read — and is a
// no-op the moment any real intake exists. See data/seedDoctorView.ts.
import "../../../doctor-web/src/styles.css";
import { seedDoctorViewIfEmpty } from "../data/seedDoctorView";

seedDoctorViewIfEmpty();

export { App as default } from "../../../doctor-web/src/App";
