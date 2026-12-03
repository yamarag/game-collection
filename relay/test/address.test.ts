import { checkUrl, isBlockedIp } from "../src/images/address";
import { sniffImageType } from "../src/images/sniff";

test.each([
  "http://127.0.0.1/a.png",
  "http://10.1.2.3/",
  "http://169.254.169.254/latest",
  "http://172.16.0.1/",
  "http://192.168.0.1/",
  "http://100.64.0.1/",
  "http://0.0.0.0/",
  "http://[::1]/",
  "http://[fd00::1]/",
  "http://[fe80::1]/",
  "http://[::ffff:192.168.0.1]/",
  "http://localhost/",
  "http://app.localhost/",
  "http://printer.local/",
  "http://metadata.internal/",
  "http://2130706433/",
  "http://0x7f.0.0.1/",
])("%s は blocked_address", (u) =>
  expect(checkUrl(u)).toEqual({ ok: false, code: "blocked_address" }),
);

test.each([
  "ftp://example.com/a.png",
  "file:///etc/passwd",
  "http://user:pw@example.com/",
  "http://example.com:8080/",
  "not a url",
  "",
])("%s は invalid_url", (u) => expect(checkUrl(u)).toEqual({ ok: false, code: "invalid_url" }));

test("公開のアドレスは通す", () => {
  const r = checkUrl("https://thumbnail.image.rakuten.co.jp/a.jpg?_ex=200x200");
  expect(r.ok && r.url.hostname).toBe("thumbnail.image.rakuten.co.jp");
  expect(checkUrl("http://example.com:80/a.png").ok).toBe(true);
  expect(checkUrl("https://93.184.216.34/a.png").ok).toBe(true);
});

test.each([
  ["8.8.8.8", false],
  ["1.1.1.1", false],
  ["172.32.0.1", false],
  ["198.18.0.1", true],
  ["224.0.0.1", true],
  ["255.255.255.255", true],
  ["192.0.0.8", true],
  ["2606:4700:4700::1111", false],
  ["::", true],
  ["ff02::1", true],
  ["::ffff:8.8.8.8", false],
  ["::ffff:7f00:1", true],
])("isBlockedIp(%s) は %s", (ip, blocked) => expect(isBlockedIp(ip)).toBe(blocked));

test("sniffImageType は先頭のバイトで判定する", () => {
  const b = (...xs: number[]) => new Uint8Array([...xs, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(sniffImageType(b(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  expect(sniffImageType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  expect(sniffImageType(new TextEncoder().encode("GIF89a......"))).toBe("image/gif");
  expect(sniffImageType(new TextEncoder().encode("GIF87a......"))).toBe("image/gif");
  expect(sniffImageType(new TextEncoder().encode("RIFF\x10\x00\x00\x00WEBPVP8 "))).toBe(
    "image/webp",
  );
  expect(sniffImageType(new TextEncoder().encode("RIFF\x10\x00\x00\x00WAVEfmt "))).toBeNull();
  expect(sniffImageType(new TextEncoder().encode("<!doctype html>"))).toBeNull();
  expect(sniffImageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
});
