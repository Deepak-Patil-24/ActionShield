import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("/usr/local/share/bun-global/node_modules/playwright");

const VIDEO_DIR = path.dirname(new URL(import.meta.url).pathname);
const PKG_DIR = path.resolve(VIDEO_DIR, "..");
const TIMINGS = JSON.parse(fs.readFileSync(path.join(VIDEO_DIR, "audio/timings.json"), "utf8"));
const OUTPUT_MP4 = path.join(VIDEO_DIR, "ActionShield_Explainer_Video.mp4");
const FULL_WAV = path.join(VIDEO_DIR, "audio/full_narration.wav");

const FPS = 15;
const TOTAL_FRAMES = Math.ceil(TIMINGS.totalDuration * FPS);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
      let filePath = path.join(rootDir, safePath);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        return res.end("Forbidden");
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        return res.end("Not found");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function main() {
  const { server, port } = await startStaticServer(PKG_DIR);
  const browser = await chromium.launch({
    headless: true,
    executablePath: "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/video/explainer_stage.html`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__READY));
    const cdp = await context.newCDPSession(page);

    console.log(`[RENDER] Starting ${TOTAL_FRAMES} frames at ${FPS}fps (${TIMINGS.totalDuration.toFixed(2)}s)...`);

    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-r",
        String(FPS),
        "-i",
        "-",
        "-i",
        FULL_WAV,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-shortest",
        OUTPUT_MP4,
      ],
      { stdio: ["pipe", "ignore", "pipe"] }
    );

    let ffmpegStderr = "";
    ffmpeg.stderr.on("data", (chunk) => {
      ffmpegStderr = (ffmpegStderr + chunk.toString()).slice(-2000);
    });

    const tStart = Date.now();
    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const tSec = f / FPS;
      await page.evaluate((t) => window.seekToTime(t), tSec);
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 86,
        optimizeForSpeed: true,
      });
      const buf = Buffer.from(data, "base64");

      const ok = ffmpeg.stdin.write(buf);
      if (!ok) {
        await new Promise((res) => ffmpeg.stdin.once("drain", res));
      }

      if ((f + 1) % 300 === 0 || f === TOTAL_FRAMES - 1) {
        const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);
        console.log(`[RENDER] Frame ${f + 1}/${TOTAL_FRAMES} (${(((f + 1) / TOTAL_FRAMES) * 100).toFixed(1)}%) - ${elapsed}s elapsed`);
      }
    }

    ffmpeg.stdin.end();
    const exitCode = await new Promise((res) => ffmpeg.on("close", res));
    if (exitCode !== 0) {
      throw new Error(`ffmpeg exited with code ${exitCode}: ${ffmpegStderr}`);
    }

    const probe = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration,size", "-of", "json", OUTPUT_MP4],
      { encoding: "utf8" }
    );
    console.log(`[SUCCESS] Video rendered: ${OUTPUT_MP4}\n${probe}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("Video render failed:", err);
  process.exit(1);
});
