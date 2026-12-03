// 画像URLの取り込みで、内部のアドレスへ通信しないための確認

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function parseIpv4(ip: string): number[] | null {
  const m = IPV4.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((p) => p <= 255) ? parts : null;
}

// [ネットワーク, 長さ]
const BLOCKED_V4: ReadonlyArray<readonly [number[], number]> = [
  [[0, 0, 0, 0], 8],
  [[10, 0, 0, 0], 8],
  [[100, 64, 0, 0], 10],
  [[127, 0, 0, 0], 8],
  [[169, 254, 0, 0], 16],
  [[172, 16, 0, 0], 12],
  [[192, 0, 0, 0], 24],
  [[192, 168, 0, 0], 16],
  [[198, 18, 0, 0], 15],
  [[224, 0, 0, 0], 3],
];

const toInt = (p: number[]) => ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;

function isBlockedV4(parts: number[]): boolean {
  const ip = toInt(parts);
  return BLOCKED_V4.some(([net, len]) => {
    const mask = len === 0 ? 0 : (~0 << (32 - len)) >>> 0;
    return (ip & mask) === (toInt(net) & mask);
  });
}

// IPv6 を16ビットの8つの数に直す。IPv4 を埋め込んだ形（::ffff:1.2.3.4）も読む
function parseIpv6(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const tail: number[] = [];
  const lastColon = text.lastIndexOf(":");
  const v4 = parseIpv4(text.slice(lastColon + 1));
  if (v4) {
    tail.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
    // 埋め込みの IPv4 を仮の "0" に置き換えて読み、後で取り除く
    text = text.slice(0, lastColon + 1) + "0";
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const read = (s: string) => (s === "" ? [] : s.split(":"));
  const head = read(halves[0]);
  const rest = halves.length === 2 ? read(halves[1]) : [];
  const groups = [...head, ...rest];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  let nums = groups.map((g) => parseInt(g, 16));
  if (v4) nums = nums.slice(0, -1);
  const headNums = nums.slice(0, head.length);
  const restNums = nums.slice(head.length);
  const known = headNums.length + restNums.length + tail.length;
  if (halves.length === 1 && known !== 8) return null;
  if (halves.length === 2 && known > 7) return null;
  const zeros = new Array(8 - known).fill(0);
  return halves.length === 2
    ? [...headNums, ...zeros, ...restNums, ...tail]
    : [...headNums, ...restNums, ...tail];
}

function embeddedV4(hi: number, lo: number): number[] {
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
}

/** 内部・予約のアドレスなら true。読めないアドレスも true（通信しない側に倒す） */
export function isBlockedIp(ip: string): boolean {
  const v4 = parseIpv4(ip);
  if (v4) return isBlockedV4(v4);
  const g = parseIpv6(ip);
  if (!g) return true;
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8
  // IPv4 を埋め込んだ形は、その IPv4 で判定する
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  if (zeros(0, 5) && (g[5] === 0xffff || g[5] === 0)) return isBlockedV4(embeddedV4(g[6], g[7]));
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return isBlockedV4(embeddedV4(g[6], g[7]));
  if (g[0] === 0x2002) return isBlockedV4(embeddedV4(g[1], g[2]));
  return false;
}

/** ホスト名が IP アドレスの文字列なら、角かっこを外したアドレスを返す */
export function ipLiteral(hostname: string): string | null {
  if (hostname.startsWith("[") && hostname.endsWith("]")) return hostname.slice(1, -1);
  return parseIpv4(hostname) ? hostname : null;
}

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal"];

export type CheckedUrl =
  { ok: true; url: URL } | { ok: false; code: "invalid_url" | "blocked_address" };

/** http/https・既定のポート・認証情報なし・内部の名前やアドレスでないことを確かめる */
export function checkUrl(raw: string): CheckedUrl {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, code: "invalid_url" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return { ok: false, code: "invalid_url" };
  if (url.username || url.password || url.port) return { ok: false, code: "invalid_url" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    return { ok: false, code: "blocked_address" };
  }
  const ip = ipLiteral(host);
  if (ip && isBlockedIp(ip)) return { ok: false, code: "blocked_address" };
  return { ok: true, url };
}
