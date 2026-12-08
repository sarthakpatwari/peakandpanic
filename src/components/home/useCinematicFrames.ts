"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type DecodedFrame =
  | { kind: "bitmap"; source: ImageBitmap }
  | { kind: "element"; source: HTMLImageElement; objectUrl: string };

interface FrameManifest {
  count: number;
  pattern: string;
  chapters?: Array<{ id: string; start: number }>;
}

type DrawFrame = (canvas: HTMLCanvasElement | null, progress: number) => void;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const OPENING_SHOT_FRAME_COUNT = 45;
const OPENING_VERTICAL_CROP_RATIO = 97 / 788;

function releaseFrame(frame: DecodedFrame) {
  if (frame.kind === "bitmap") frame.source.close();
  else URL.revokeObjectURL(frame.objectUrl);
}

async function decodeFrame(blob: Blob): Promise<DecodedFrame> {
  if (typeof createImageBitmap === "function") {
    try {
      return { kind: "bitmap", source: await createImageBitmap(blob) };
    } catch {
      // Some WebViews and background tabs intermittently reject bitmap decoding.
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  const source = new Image();
  source.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    source.onload = () => resolve();
    source.onerror = () => reject(new Error("Unable to decode cinematic frame"));
    source.src = objectUrl;
  });
  return { kind: "element", source, objectUrl };
}

export function useCinematicFrames(manifestUrl: string) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const drawRef = useRef<DrawFrame>(() => undefined);

  const draw = useCallback<DrawFrame>((canvas, progress) => {
    drawRef.current(canvas, progress);
  }, []);

  useEffect(() => {
    let alive = true;
    let manifest: FrameManifest | null = null;
    const decoded = new Map<number, DecodedFrame>();
    const loading = new Map<number, Promise<DecodedFrame | null>>();
    const last = { canvas: null as HTMLCanvasElement | null, progress: 0 };

    const frameUrl = (index: number) => {
      if (!manifest) return "";
      const number = String(index + 1).padStart(4, "0");
      const filename = manifest.pattern.replace("%04d", number);
      return new URL(filename, new URL(manifestUrl, window.location.href)).toString();
    };

    const dimensions = (frame: DecodedFrame) => {
      if (frame.kind === "bitmap") {
        return { width: frame.source.width, height: frame.source.height };
      }
      return {
        width: frame.source.naturalWidth || frame.source.width,
        height: frame.source.naturalHeight || frame.source.height,
      };
    };

    const paint = (canvas: HTMLCanvasElement | null, progress: number) => {
      if (!canvas || !manifest?.count) return;
      last.canvas = canvas;
      last.progress = clamp(progress);
      const target = Math.round(last.progress * (manifest.count - 1));

      let frameIndex = target;
      let frame = decoded.get(frameIndex);
      if (!frame) {
        for (let distance = 1; distance < manifest.count; distance += 1) {
          const previousIndex = target - distance;
          const nextIndex = target + distance;
          frame = decoded.get(previousIndex);
          if (frame) {
            frameIndex = previousIndex;
            break;
          }
          frame = decoded.get(nextIndex);
          if (frame) {
            frameIndex = nextIndex;
            break;
          }
        }
      }
      if (!frame) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const context = canvas.getContext("2d", { alpha: false });
      if (!context) return;
      const sourceSize = dimensions(frame);
      const cropOpeningShot = frameIndex < OPENING_SHOT_FRAME_COUNT;
      const sourceY = cropOpeningShot
        ? Math.round(sourceSize.height * OPENING_VERTICAL_CROP_RATIO)
        : 0;
      const sourceHeight = sourceSize.height - (sourceY * 2);
      const scale = Math.max(width / sourceSize.width, height / sourceHeight);
      const drawWidth = sourceSize.width * scale;
      const drawHeight = sourceHeight * scale;
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);
      context.drawImage(
        frame.source,
        0,
        sourceY,
        sourceSize.width,
        sourceHeight,
        (width - drawWidth) / 2,
        (height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
    };

    const trimCache = (center: number) => {
      if (decoded.size <= 54) return;
      for (const [index, frame] of decoded) {
        if (Math.abs(index - center) > 28 && index !== 0 && index !== (manifest?.count ?? 1) - 1) {
          releaseFrame(frame);
          decoded.delete(index);
        }
      }
    };

    const ensureFrame = (index: number) => {
      if (!manifest || index < 0 || index >= manifest.count || decoded.has(index)) {
        return Promise.resolve(decoded.get(index) ?? null);
      }
      const existing = loading.get(index);
      if (existing) return existing;

      const request = fetch(frameUrl(index), { cache: "force-cache" })
        .then((response) => {
          if (!response.ok) throw new Error(`Frame request failed: ${response.status}`);
          return response.blob();
        })
        .then(decodeFrame)
        .then((frame) => {
          if (!alive) {
            releaseFrame(frame);
            return null;
          }
          decoded.set(index, frame);
          trimCache(index);
          window.requestAnimationFrame(() => paint(last.canvas, last.progress));
          return frame;
        })
        .catch(() => null)
        .finally(() => loading.delete(index));

      loading.set(index, request);
      return request;
    };

    drawRef.current = (canvas, progress) => {
      if (!manifest) return;
      const normalized = clamp(progress);
      const target = Math.round(normalized * (manifest.count - 1));
      paint(canvas, normalized);
      void ensureFrame(target);
      for (let distance = 1; distance <= 10; distance += 1) {
        void ensureFrame(target + distance);
        if (distance <= 4) void ensureFrame(target - distance);
      }
    };

    fetch(manifestUrl, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
        return response.json() as Promise<FrameManifest>;
      })
      .then(async (payload) => {
        if (!alive || !Number.isInteger(payload.count) || payload.count < 2) return;
        manifest = payload;
        const first = await ensureFrame(0);
        if (!alive || !first) throw new Error("First cinematic frame unavailable");
        const chapterFrames = (payload.chapters ?? []).map((chapter) =>
          Math.round(clamp(chapter.start) * (payload.count - 1)),
        );
        chapterFrames.forEach((index) => void ensureFrame(index));
        setReady(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
      drawRef.current = () => undefined;
      decoded.forEach(releaseFrame);
      decoded.clear();
      loading.clear();
    };
  }, [manifestUrl]);

  return { draw, failed, ready };
}
