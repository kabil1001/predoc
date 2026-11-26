import type { DoctorOut } from "../services/apiClient";
import { t } from "../services/prompts";

export function DoctorSearchResult({ doctor, lang, onPick }: { doctor: DoctorOut; lang: string; onPick: () => void }) {
  return (
    <button className="doctor-row" onClick={onPick} data-testid="doctor-row">
      <strong>{doctor.full_name}</strong>
      <span>
        {doctor.department}
        {doctor.room_no ? ` · ${t(lang, "room")} ${doctor.room_no}` : ""}
      </span>
    </button>
  );
}
