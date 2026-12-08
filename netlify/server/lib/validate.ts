/** Small, dependency-free validation helpers for request bodies. */
import { HTTPException } from "hono/http-exception";

export const bad = (message: string): never => {
  throw new HTTPException(400, { message });
};

export const notFound = (what = "Not found"): never => {
  throw new HTTPException(404, { message: what });
};

type FieldSpec =
  | { type: "text"; max?: number; required?: boolean }
  | { type: "enum"; values: readonly string[] }
  | { type: "int"; min?: number; max?: number; nullable?: boolean }
  | { type: "date" }
  | { type: "tags" };

export type Spec = Record<string, FieldSpec>;

/**
 * Pick and validate only the fields listed in `spec` from an untrusted body.
 * Unknown keys are ignored, so clients can never write columns they shouldn't.
 */
export function pick(body: unknown, spec: Spec, { create = false } = {}): Record<string, unknown> {
  if (!body || typeof body !== "object") bad("Expected a JSON object.");
  const src = body as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(spec)) {
    const has = Object.prototype.hasOwnProperty.call(src, key);
    const v = src[key];
    if (!has || v === undefined) {
      if (create && f.type === "text" && f.required) bad(`"${key}" is required.`);
      continue;
    }
    switch (f.type) {
      case "text": {
        const s = v === null ? "" : String(v);
        const trimmed = f.required ? s.trim() : s;
        if (f.required && !trimmed) bad(`"${key}" is required.`);
        out[key] = trimmed.slice(0, f.max ?? 50000);
        break;
      }
      case "enum":
        if (typeof v !== "string" || !f.values.includes(v)) bad(`"${key}" must be one of: ${f.values.join(", ")}.`);
        out[key] = v;
        break;
      case "int": {
        if (v === null || v === "") {
          if (f.nullable) { out[key] = null; break; }
          bad(`"${key}" is required.`);
        }
        const n = Number(v);
        if (!Number.isInteger(n)) bad(`"${key}" must be a whole number.`);
        if (f.min !== undefined && n < f.min) bad(`"${key}" must be at least ${f.min}.`);
        if (f.max !== undefined && n > f.max) bad(`"${key}" must be at most ${f.max}.`);
        out[key] = n;
        break;
      }
      case "date":
        if (v === null || v === "") { out[key] = null; break; }
        if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v))) bad(`"${key}" must be a date (YYYY-MM-DD).`);
        out[key] = v;
        break;
      case "tags": {
        const arr = Array.isArray(v) ? v : String(v ?? "").split(",");
        out[key] = [...new Set(arr.map((t) => String(t).trim().slice(0, 50)).filter(Boolean))].slice(0, 30);
        break;
      }
    }
  }
  return out;
}

export function intParam(v: string | undefined): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) notFound();
  return n;
}

export function intList(v: unknown, max = 500): number[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) bad("Expected a list of ids.");
  const ids = (v as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)].slice(0, max);
}

/** Escape LIKE wildcards in a user search string. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
