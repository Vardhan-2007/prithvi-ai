// Shapes shared by the citizen portal and the officer desk. They mirror backend/api/civic.py.
export type Kind = "water_on_road" | "water_in_building" | "blocked_drain" | "other";
export type Depth = "unknown" | "ankle" | "knee" | "waist";
export type Status = "submitted" | "verified" | "rejected" | "duplicate" | "assigned" | "in_progress" | "resolved" | "closed";
export type DataLabel = "citizen_reported" | "verified";
export type Role = "officer" | "supervisor";

export const KINDS: Kind[] = ["water_on_road", "water_in_building", "blocked_drain", "other"];
export const DEPTHS: Depth[] = ["unknown", "ankle", "knee", "waist"];
export const STATUSES: Status[] = ["submitted", "verified", "assigned", "in_progress", "resolved", "closed", "rejected", "duplicate"];
export const OPEN_STATUSES: Status[] = ["submitted", "verified", "assigned", "in_progress"];

/** What a citizen sends. `client_id` is made on the device so a retry cannot create a second report. */
export interface ReportDraft {
  client_id: string; lat: number; lon: number; kind: Kind; depth_class: Depth; description: string; lang: "en" | "te"; observed_at: string;
}
export interface Receipt { ref: string; status: Status; created_at: string; zone_id: string; data_status: DataLabel; already_received?: boolean; message?: string; is_synthetic?: boolean }
export interface TimelineItem { at: string; status: Status; note: string }
export interface Tracked { ref: string; status: Status; data_status: DataLabel; kind: Kind; depth_class: Depth; zone_id: string; created_at: string; is_synthetic: boolean; timeline: TimelineItem[] }
export interface CommunityReport { zone_id: string; lat: number; lon: number; kind: Kind; depth_class: Depth; status: Status; data_status: DataLabel; created_at: string; is_synthetic: boolean }

export interface PriorityFactor { label: string; points: number; basis: string }
export interface DeskReport {
  ref: string; status: Status; kind: Kind; depth_class: Depth; description: string; lang: string; lat: number; lon: number; zone_id: string;
  observed_at: string; created_at: string; assigned_to: string | null; duplicate_of: string | null; is_synthetic: boolean; data_status: DataLabel;
  priority: { score: number; factors: PriorityFactor[] };
}
export interface DeskEvent { at: string; from: Status | null; to: Status; note: string; public: boolean; actor: string }
export interface DeskDetail extends DeskReport { events: DeskEvent[] }
export interface Officer { id: number; name: string; role: Role }
export interface DeskUser { id: number; name: string; role: Role; email: string; organisation: { id: string; name: string; is_demo: boolean } }

/** Mirrors the server's table so the screen only offers moves the server will accept. The server is still the authority. */
export const MOVES: Record<Status, { to: Status; role: Role }[]> = {
  submitted: [{ to: "verified", role: "officer" }, { to: "rejected", role: "officer" }, { to: "duplicate", role: "officer" }],
  verified: [{ to: "assigned", role: "officer" }, { to: "rejected", role: "officer" }, { to: "duplicate", role: "officer" }],
  assigned: [{ to: "in_progress", role: "officer" }, { to: "verified", role: "officer" }],
  in_progress: [{ to: "resolved", role: "officer" }],
  resolved: [{ to: "closed", role: "supervisor" }, { to: "in_progress", role: "supervisor" }],
  rejected: [], duplicate: [], closed: [],
};
