export type LngLat = [number, number];

export type Mode =
  | "drive" | "motorcycle" | "walk" | "metro" | "train" | "cycle" | "bus" | "flight" | "ferry" | "other";

export interface Visit {
  id: string;
  kind: "visit";
  start: number; // epoch ms (UTC)
  end: number;
  startOff: number; // local UTC offset in minutes at the place
  endOff: number;
  at: LngLat;
  placeKey: string;
  semantic: string | null;
  /** 0 = top level; >0 = a place inside another place (e.g. a shop in a mall) */
  level: number;
  /** true when inferred from raw GPS points rather than recorded by Google */
  derived: boolean;
}

export interface Journey {
  id: string;
  kind: "journey";
  start: number;
  end: number;
  startOff: number;
  endOff: number;
  mode: Mode;
  rawType: string | null;
  from: LngLat;
  to: LngLat;
  path: LngLat[];
  /** epoch ms for each path point (interpolated by distance when the export has none) */
  times: number[];
  /** indices i where the hop path[i-1] → path[i] is physically impossible (a GPS jump, not travel) */
  breaks: number[];
  /** metres; null when it cannot be stated reliably */
  distance: number | null;
  distanceSource: "recorded" | "path" | null;
  /** why the distance was withheld */
  distanceIssue: "implausible-speed" | "conflict" | "no-data" | null;
  /** false when only the endpoints are known and the line is a straight connection */
  hasPath: boolean;
  fromCity: string | null;
  toCity: string | null;
  derived: boolean;
}

export interface Place {
  key: string;
  at: LngLat;
  placeId: string | null;
  name: string | null; // only when present in the export
  address: string | null;
  semantic: string | null;
  city: string | null; // nearest city, looked up offline
  country: string | null; // ISO code
}

export type ExportFormat = "android" | "ios" | "takeout" | "records";

export interface Dataset {
  version: 3;
  fileNames: string[];
  formats: ExportFormat[];
  isSample: boolean;
  visits: Visit[]; // sorted by start
  journeys: Journey[]; // sorted by start
  places: Record<string, Place>;
  skipped: number; // malformed records ignored
  duplicates: number;
}

export type Event = Visit | Journey;
