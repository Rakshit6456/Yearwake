"use client";
import { useState } from "react";

// Steps follow Google's help page: https://support.google.com/maps/answer/6258979
const B = ({ children }: { children: React.ReactNode }) => <span className="text-ink">{children}</span>;
const GUIDES = {
  iphone: {
    label: "iPhone",
    steps: [
      <>Open the <B>Google Maps</B> app and tap your <B>profile picture</B>.</>,
      <>Tap <B>Settings</B>, then <B>Location &amp; Privacy</B>.</>,
      <>Tap <B>Export Timeline data</B>.</>,
      <>Tap <B>Save to Files</B>, pick a folder, then tap <B>Save</B>.</>,
    ],
    file: "location-history.json",
    move: "AirDrop it to your Mac, or save it to iCloud Drive",
  },
  android: {
    label: "Android",
    steps: [
      <>Open your phone’s <B>Settings</B> app, not Google Maps.</>,
      <>Tap <B>Location</B>, then <B>Location services</B>, then <B>Timeline</B>.</>,
      <>Tap <B>Export Timeline data</B>, then <B>Continue</B>.</>,
      <>Pick a folder such as Downloads, then tap <B>Save</B>. Wait for “Export complete”.</>,
    ],
    file: "Timeline.json",
    move: "use Quick Share or a USB cable",
  },
};
type Phone = keyof typeof GUIDES;

export default function ExportGuide() {
  const [phone, setPhone] = useState<Phone>(() => (/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? "iphone" : "android"));
  const g = GUIDES[phone];
  return (
    <section aria-labelledby="guide">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="guide" className="text-[15px] font-medium text-ink">Get your file from your phone</h2>
        <div role="group" aria-label="Phone type" className="flex gap-1">
          {(Object.keys(GUIDES) as Phone[]).map((k) => (
            <button key={k} className="btn !h-8" aria-pressed={phone === k} onClick={() => setPhone(k)}>{GUIDES[k].label}</button>
          ))}
        </div>
      </div>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 marker:text-faint">
        {g.steps.map((s, i) => <li key={i} className="pl-1">{s}</li>)}
      </ol>
      <p className="mt-3">The file is usually called <B>{g.file}</B>. Open it here on your phone, or move it to a computer first: {g.move}.</p>
      <details className="mt-3">
        <summary className="cursor-pointer text-ink">Can’t find it, or nothing to export?</summary>
        <div className="mt-2 space-y-2">
          <p>Update Google Maps first. Menu names vary a little between versions, so try searching your settings for “Timeline”.</p>
          <p>Timeline is stored on each phone separately. Export from the phone you carried, signed in to the account you used. If Timeline was never turned on, there is no history to export.</p>
          <p>Older Google Takeout files also work: the monthly Semantic Location History files (select them all at once) and Records.json. Unzip them first.</p>
          <p><a className="text-ink underline underline-offset-2" href="https://support.google.com/maps/answer/6258979" target="_blank" rel="noreferrer noopener">Google’s help page</a> has the latest steps.</p>
        </div>
      </details>
    </section>
  );
}
