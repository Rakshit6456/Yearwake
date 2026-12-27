/// <reference lib="webworker" />
import { Geocoder, type CityTable } from "@/lib/geocode";
import { Collector, TimelineError } from "@/lib/parse";
import type { Dataset, ExportFormat } from "@/lib/types";

export type ParseRequest = { files: File[]; origin: string; sample: boolean };
export type ParseResponse =
  | { type: "progress"; label: string }
  | { type: "done"; dataset: Dataset; warnings: string[] }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: ParseResponse) => ctx.postMessage(m);

ctx.onmessage = async (e: MessageEvent<ParseRequest>) => {
  const { files, origin, sample } = e.data;
  try {
    const warnings: string[] = [];
    let geocoder: Geocoder | null = null;
    try {
      const r = await fetch(origin + "/geo/cities.json"); // static, same-origin
      if (!r.ok) throw new Error();
      geocoder = new Geocoder((await r.json()) as CityTable);
    } catch {
      warnings.push("The offline city list could not be loaded, so cities and countries are unavailable.");
    }
    const c = new Collector(geocoder);
    const formats: ExportFormat[] = [], used: string[] = [];
    let isSample = sample;
    for (const f of files) {
      try {
        post({ type: "progress", label: `Reading ${f.name}` });
        if (f.size === 0) throw new TimelineError("The file is empty.");
        if (f.size > 500e6) throw new TimelineError("The file is over 500 MB, more than a browser can parse at once.");
        const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
        if (head[0] === 0x50 && head[1] === 0x4b) throw new TimelineError("This is a ZIP archive. Unzip it, then drop the JSON files here.");
        let json: unknown;
        try {
          json = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
        } catch {
          throw new TimelineError("This isn't valid JSON. The export may be incomplete, so try exporting it again.");
        }
        post({ type: "progress", label: "Tracing visits and journeys" });
        formats.push(c.add(json));
        if ((json as { _sample?: boolean })._sample) isSample = true;
        used.push(f.name);
      } catch (err) {
        const msg = err instanceof TimelineError ? err.message : "Something unexpected in this file could not be read.";
        if (files.length === 1) throw new TimelineError(msg);
        warnings.push(`${f.name}: ${msg}`);
      }
    }
    if (!used.length) throw new TimelineError(warnings.join(" ") || "No readable files.");
    const dataset = c.finish(used, [...new Set(formats)], isSample);
    if (dataset.skipped) warnings.push(`${dataset.skipped.toLocaleString("en-US")} malformed records were ignored.`);
    if (dataset.duplicates) warnings.push(`${dataset.duplicates.toLocaleString("en-US")} duplicate records were merged.`);
    post({ type: "done", dataset, warnings });
  } catch (err) {
    post({ type: "error", message: err instanceof TimelineError ? err.message : "The file could not be read." });
  }
};
