import type { Condition } from "@/lib/condition";
import { CONDITIONS, EXTRAS, FORMATS, KINDS, type Filters } from "./filters";
import type { ListSort } from "./shelf";

function parseSet<T>(raw: string | null, accept: (v: string) => T | undefined): Set<T> {
  const out = new Set<T>();
  for (const part of (raw ?? "").split(",")) {
    const v = accept(part.trim());
    if (v !== undefined) out.add(v);
  }
  return out;
}

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (v: string) =>
    list.find((x) => x === v);

export function parseListParams(
  params: URLSearchParams,
  platformIds: ReadonlySet<string>,
): { filters: Filters; sort: ListSort } {
  const filters: Filters = {
    kind: parseSet(params.get("kind"), oneOf(KINDS)),
    platform: parseSet(params.get("platform"), (v) => (platformIds.has(v) ? v : undefined)),
    condition: parseSet<Condition>(params.get("cond"), (v) =>
      CONDITIONS.find((c) => String(c) === v),
    ),
    format: parseSet(params.get("format"), oneOf(FORMATS)),
    extras: parseSet(params.get("extras"), oneOf(EXTRAS)),
    q: params.get("q") ?? "",
  };
  return { filters, sort: params.get("sort") === "newest" ? "newest" : "title" };
}

export function toListParams(filters: Filters, sort: ListSort): URLSearchParams {
  const params = new URLSearchParams();
  const put = (key: string, values: Iterable<string | number>) => {
    const joined = [...values].join(",");
    if (joined !== "") params.set(key, joined);
  };
  put("kind", filters.kind);
  put("platform", filters.platform);
  put("cond", filters.condition);
  put("format", filters.format);
  put("extras", filters.extras);
  if (filters.q.trim() !== "") params.set("q", filters.q);
  if (sort === "newest") params.set("sort", "newest");
  return params;
}
