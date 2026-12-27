// Renders Year Replay to video, frame by frame, from the fictional sample data only.
// Needs: npm run dev, Google Chrome and ffmpeg.   node scripts/record.mjs [outDir]
// Each section renders in its own browser (three at a time), then they are joined.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? "promo", FPS = 30, FILM = 60, PREROLL = 2.5;
mkdirSync(out, { recursive: true });
const real = (ms) => new Promise((r) => setTimeout(r, ms));
const SECTIONS = [
  () => [0.5, 6.2],
  (m) => [m[1], m[1] + 4.5],
  (m) => [m[3], (m[3] + m[4]) / 2],
  (m) => [(m[3] + m[4]) / 2, m[4] - 0.1],
  (m) => [m[9], m[9] + 6.5],
  () => [FILM - 1.2, FILM + 6],
];

async function render(n) {
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
    await page.addInitScript(() => { delete Element.prototype.animate; }); // animations then follow the fake clock
    await page.clock.install();
    await page.goto("http://localhost:3000");
    await page.getByRole("button", { name: "Explore sample data" }).click();
    await page.waitForFunction(() => window.__tv && window.__map.getSource("trail"), null, { polling: 200 });
    const loaded = async () => { for (let i = 0; i < 80 && !(await page.evaluate(() => window.__map.areTilesLoaded())); i++) await real(20); };
    await page.clock.pauseAt(Date.now() + 8000);
    await page.evaluate((s) => window.__tv.actions.startReplay(s), FILM);
    await page.clock.runFor(3200); // long enough for the player controls to fade out
    const months = await page.evaluate(() => window.__tv.director.current.months.map((m) => m.at));
    const [from, to] = SECTIONS[n](months);
    // Start slightly early, off camera, so titles, trails and map tiles are already settled.
    const start = Math.max(0, from - PREROLL);
    await page.evaluate((x) => { const { clock, director } = window.__tv; clock.film = x; clock.t = director.current.timeAt(x); }, start);
    for (let i = 0; i < 15; i++) { await page.clock.runFor(1); await real(60); await loaded(); }
    const step = async (i) => { await page.clock.runFor(i % 3 ? 33 : 34); await loaded(); };
    for (let i = 0; i < Math.round((from - start) * FPS); i++) await step(i);
    const file = `${out}/part${n}.mp4`;
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", `${FPS}`, "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-vf", "scale=out_range=tv,format=yuv420p", "-color_range", "tv", file], { stdio: ["pipe", "inherit", "inherit"] });
    const total = Math.round((to - from) * FPS);
    for (let i = 0; i < total; i++) {
      await step(i);
      const img = await page.screenshot({ type: "jpeg", quality: 95 });
      if (!ff.stdin.write(img)) await new Promise((r) => ff.stdin.once("drain", r));
    }
    ff.stdin.end();
    const code = await new Promise((r) => ff.on("close", r));
    if (code) throw new Error(`ffmpeg exited with ${code}`);
    console.log(`section ${n}: ${total} frames`);
  } finally { await browser.close(); }
}

const queue = SECTIONS.map((_, i) => i);
await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const n = queue.shift(); await render(n).catch((e) => { console.log(`section ${n} failed, retrying: ${e.message.split("\n")[0]}`); return render(n); }); } }));
writeFileSync(`${out}/parts.txt`, SECTIONS.map((_, i) => `file 'part${i}.mp4'`).join("\n"));
await new Promise((ok, no) => spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", `${out}/parts.txt`, "-c", "copy", "-movflags", "+faststart", `${out}/yearwake-replay.mp4`], { stdio: "inherit" }).on("close", (c) => (c ? no(new Error("join failed")) : ok())));
