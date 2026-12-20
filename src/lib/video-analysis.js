import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { assertPublicHttpUrl } from "./safe-url.js";

const VIDEO_HOSTS = new Set(["video.twimg.com", "pbs.twimg.com"]);

function run(command, args, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${command} timed out`));
    }, timeoutMs);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `${command} exited ${code}`));
    });
  });
}

async function downloadAllowed(url, maxBytes) {
  const target = await assertPublicHttpUrl(url);
  const host = target.parsed.hostname.toLowerCase();
  if (![...VIDEO_HOSTS].some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    throw new Error("Video host is not allowed");
  }
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > maxBytes) throw new Error("Video is too large");
  return buffer;
}

async function describeFrames(frames) {
  const key = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!key || !frames.length) return "";
  const content = [
    {
      type: "text",
      text: "Describe only what is visible in these video frames: place, objects, on-screen text, and whether the footage looks like a camera recording. Do not decide if a news claim is true. Answer in one short paragraph.",
    },
    ...frames.map((frame) => ({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${frame.toString("base64")}` },
    })),
  ];
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      max_tokens: 220,
      messages: [{ role: "user", content }],
    }),
  });
  if (!response.ok) return "";
  const data = await response.json();
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

export async function analyzePostVideo(video) {
  if (!video?.url) return "";
  const seconds = Number(video.duration);
  const size =
    video.width && video.height ? `${video.width}x${video.height}` : "";
  const base = [
    Number.isFinite(seconds) ? `Video ${seconds.toFixed(1)} s` : "Video attached",
    size,
  ]
    .filter(Boolean)
    .join(", ");

  const frames = [];
  let dir = "";
  try {
    const source = video.previewUrl || video.url;
    const bytes = await downloadAllowed(source, source === video.url ? 20_000_000 : 2_000_000);
    if (source !== video.url) {
      frames.push(bytes);
    } else {
      dir = await mkdtemp(join(tmpdir(), "rostyshka-video-"));
      const file = join(dir, "clip.mp4");
      await writeFile(file, bytes);
      const stamps = ["0.4", "1.5", "3"];
      for (const stamp of stamps) {
        const frame = join(dir, `frame-${stamp}.jpg`);
        await run("ffmpeg", ["-y", "-ss", stamp, "-i", file, "-frames:v", "1", "-q:v", "4", frame]).catch(
          () => "",
        );
        const image = await readFile(frame).catch(() => null);
        if (image?.length) frames.push(image);
      }
    }
  } catch {
    if (video.thumbnail) {
      try {
        frames.push(await downloadAllowed(video.thumbnail, 2_000_000));
      } catch {
        // Thumbnail is optional context.
      }
    }
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }

  const description = await describeFrames(frames).catch(() => "");
  if (description) return `${base}. ${description}`;
  if (frames.length) return `${base}. Frames read: ${frames.length}.`;
  return `${base}.`;
}
