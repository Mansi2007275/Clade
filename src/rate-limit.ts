import type { RequestHandler } from "express";

// Fixed-window, in-memory rate limiter keyed by client IP. No dependencies.
export function rateLimit(limit: number, windowMs = 60_000, now = () => Date.now()): RequestHandler {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Rate limit must be a positive integer");
  const windows = new Map<string, { start: number; count: number }>();
  let lastSweep = now();

  return (request, response, next) => {
    const time = now();
    if (time - lastSweep > windowMs) {
      for (const [key, window] of windows) if (time - window.start >= windowMs) windows.delete(key);
      lastSweep = time;
    }
    const key = request.ip ?? "unknown";
    let window = windows.get(key);
    if (!window || time - window.start >= windowMs) {
      window = { start: time, count: 0 };
      windows.set(key, window);
    }
    window.count += 1;
    if (window.count <= limit) return next();
    response.set("Retry-After", String(Math.max(1, Math.ceil((window.start + windowMs - time) / 1000))));
    response.status(429).json({ error: "Too many requests. Try again later." });
  };
}

export function limitSetting(value: string | undefined, fallback: number, name: string) {
  if (value === undefined || value === "") return fallback;
  if (!/^[1-9]\d{0,6}$/.test(value)) throw new Error(`${name} must be a positive integer`);
  return Number(value);
}
