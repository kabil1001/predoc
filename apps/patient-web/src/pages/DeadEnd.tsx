// Every dead-end gives a clear next step (SC-003): decline / no caregiver / needs guardian
// ("see the doctor as usual"), "I don't know" / no eligible doctors ("ask at the desk", T048),
// expired link (T031) and an invalid QR code.
import { Screen, type Voice } from "../components/Screen";
import { CameraIcon, ReceiptIcon, StethoscopeIcon } from "../components/icons";
import { t } from "../services/prompts";

export type DeadEndKind =
  | "see_doctor_as_usual"
  | "needs_guardian"
  | "desk_message"
  | "session_expired"
  | "session_ended"
  | "invalid_qr";

export function DeadEnd({ voice, kind }: { voice: Voice; kind: DeadEndKind }) {
  return (
    <Screen voice={voice} promptId={kind} caption={t(voice.lang, kind)}>
      <div className="dead-end-icon" aria-hidden="true" data-testid={`dead-end-${kind}`}>
        {kind === "desk_message" ? <ReceiptIcon /> : kind === "session_expired" || kind === "invalid_qr" ? <CameraIcon /> : <StethoscopeIcon />}
      </div>
    </Screen>
  );
}

// Named wrappers matching tasks.md file names.
export const DoctorUnknown = ({ voice }: { voice: Voice }) => <DeadEnd voice={voice} kind="desk_message" />;
export const NoCaregiver = ({ voice }: { voice: Voice }) => <DeadEnd voice={voice} kind="see_doctor_as_usual" />;
export const SessionExpired = ({ voice }: { voice: Voice }) => <DeadEnd voice={voice} kind="session_expired" />;
