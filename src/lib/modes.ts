import type { Mode } from "./types";

// Fixed hue per mode (validated categorical order for dark surfaces). Never re-ranked.
export const MODES: Record<Mode, { label: string; color: string; max: number }> = {
  // max = highest believable average speed in km/h, used to reject bad distances
  drive: { label: "Driving", color: "#338ced", max: 200 },
  motorcycle: { label: "Motorcycle", color: "#e76624", max: 200 },
  walk: { label: "Walking", color: "#00a888", max: 15 },
  metro: { label: "Metro & tram", color: "#d28e05", max: 160 },
  train: { label: "Train", color: "#e24d8b", max: 400 },
  cycle: { label: "Cycling", color: "#0aac23", max: 60 },
  bus: { label: "Bus", color: "#9887ef", max: 150 },
  flight: { label: "Flight", color: "#eb6263", max: 1200 },
  ferry: { label: "Ferry", color: "#9aa3ad", max: 100 },
  other: { label: "Other / unknown", color: "#7d8590", max: 1200 },
};
export const MODE_ORDER = Object.keys(MODES) as Mode[];

export function toMode(raw: string | null | undefined): Mode {
  const s = (raw ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  if (/MOTORCYCL|SCOOTER_MOTOR/.test(s)) return "motorcycle";
  if (/VEHICLE|DRIVING|TAXI|^IN_CAR/.test(s)) return "drive";
  if (/WALK|RUNNING|ON_FOOT|HIKING/.test(s)) return "walk";
  if (/CYCL|BICYCLE/.test(s)) return "cycle";
  if (/SUBWAY|TRAM|FUNICULAR|GONDOLA|CABLECAR|METRO/.test(s)) return "metro";
  if (/TRAIN|RAIL/.test(s)) return "train";
  if (/BUS/.test(s)) return "bus";
  if (/FLYING|FLIGHT|PLANE/.test(s)) return "flight";
  if (/FERRY|BOAT|SAILING/.test(s)) return "ferry";
  return "other";
}
