// T063: decide whether this device can do voice at all. If not (no MediaRecorder/getUserMedia,
// or the mic was refused), the session switches to tap mode; spoken prompts keep playing.
import { recordingSupported } from "./useRecorder";

export async function micUsable(): Promise<boolean> {
  if (!recordingSupported()) return false;
  try {
    const status = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    if (status?.state === "denied") return false;
  } catch {
    /* Safari: permissions.query("microphone") unsupported; assume usable until refused */
  }
  return true;
}
