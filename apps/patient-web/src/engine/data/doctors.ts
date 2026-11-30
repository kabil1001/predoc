// Static doctor roster — ported from seed/hospitals/city-general.yaml (see app/seed.py's
// `seed_hospital` for the original semantics this mirrors: each doctor belongs to a department,
// and a department's `starter_set_key` picks its question set unless the doctor overrides it).
import hospitalRaw from "./hospital.json";

export interface DoctorRow {
  doctorId: string;
  doctorCode: string;
  fullName: string;
  department: string;
  roomNo: string | null;
  active: boolean;
  visibleInList: boolean;
  published: boolean;
  questionSetKey: string;
}

interface RawHospital {
  hospital: { name: string; public_slug: string; local_language: string; languages: string[] };
  departments: { key: string; name: string; starter_set_key: string }[];
  doctors: {
    doctor_code: string; full_name: string; department: string; room_no?: string | null;
    active?: boolean; visible_in_list?: boolean; published?: boolean;
  }[];
}

const raw = hospitalRaw as RawHospital;
const deptByKey = new Map(raw.departments.map((d) => [d.key, d]));

export const HOSPITAL = raw.hospital;

export const DOCTORS: DoctorRow[] = raw.doctors.map((d, i) => {
  const dept = deptByKey.get(d.department);
  if (!dept) throw new Error(`unknown department: ${d.department}`);
  return {
    doctorId: `doctor-${i + 1}`,
    doctorCode: d.doctor_code,
    fullName: d.full_name,
    department: dept.name,
    roomNo: d.room_no ?? null,
    active: d.active ?? true,
    visibleInList: d.visible_in_list ?? true,
    published: d.published ?? false,
    questionSetKey: dept.starter_set_key,
  };
});

/** Active, visible doctors with a published question set (FR-016) — mirrors
 * app/doctors/router.py's `eligible_doctors` query. */
export function eligibleDoctors(): DoctorRow[] {
  return DOCTORS.filter((d) => d.active && d.visibleInList && d.published)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function doctorById(doctorId: string): DoctorRow | null {
  return DOCTORS.find((d) => d.doctorId === doctorId) ?? null;
}
