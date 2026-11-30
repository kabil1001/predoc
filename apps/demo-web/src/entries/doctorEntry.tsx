// Reuses the real doctor app's source unmodified (apps/doctor-web), lazy-loaded for the same
// reason as patientEntry.tsx: only one of the two apps' stylesheets is ever in the DOM at once.
import "../../../doctor-web/src/styles.css";
export { App as default } from "../../../doctor-web/src/App";
