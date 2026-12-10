import { describe, expect, it } from "vitest";
import { decodeFully, findPercentError, hasEscapes, paramsToObject, parseQuery, parseUrl, urlDecode, urlEncode } from "./url";
import * as D from "./detect";


describe("urlEncode", () => {
  const s = "a b&c=d/é?!*'()~";
  it("component mode matches encodeURIComponent", () => {
    expect(urlEncode(s, "component")).toBe(encodeURIComponent(s));
    expect(urlEncode("it's (1)*", "component", true)).toBe("it%27s%20%281%29%2A");
  });
  it("full mode keeps the URL structure", () => {
    expect(urlEncode("https://x.com/a b?q=ü#h", "full")).toBe("https://x.com/a%20b?q=%C3%BC#h");
  });
  it("form mode uses + for spaces and matches URLSearchParams / Java URLEncoder", () => {
    expect(urlEncode(s, "form")).toBe(new URLSearchParams({ x: s }).toString().slice(2));
    expect(urlEncode("a b~*", "form")).toBe("a+b%7E*");
  });
  it("reports lone surrogates with a position", () => {
    expect(() => urlEncode("ab\uD800c", "component")).toThrow(/Position 3/);
  });
});

describe("urlDecode", () => {
  it("decodes each mode", () => {
    expect(urlDecode("a%20b%2Fc", "component")).toBe("a b/c");
    expect(urlDecode("a%20b%2Fc", "full")).toBe("a b%2Fc");
    expect(urlDecode("a+b%2Bc", "form")).toBe("a b+c");
    expect(urlDecode("a+b", "component")).toBe("a+b");
    expect(urlDecode("%E1%9E%80", "component")).toBe("ក");
  });
  it("gives the position of malformed escapes", () => {
    expect(() => urlDecode("abc%2", "component")).toThrow(/Position 4: "%2"/);
    expect(() => urlDecode("ab%GGc", "component")).toThrow(/Position 3: "%GG"/);
    expect(() => urlDecode("x%E1%9E", "component")).toThrow(/Position 2: "%E1%9E" is not valid UTF-8/);
    expect(findPercentError("100% sure")).toMatch(/Position 4/);
    expect(findPercentError("ok%20fine")).toBeNull();
  });
  it("decodes double-encoded text fully", () => {
    const twice = encodeURIComponent(encodeURIComponent("a b/c"));
    expect(hasEscapes(urlDecode(twice, "component"))).toBe(true);
    expect(decodeFully(twice, "component")).toEqual({ text: "a b/c", rounds: 2 });
    expect(decodeFully("plain", "component")).toEqual({ text: "plain", rounds: 0 });
  });
});

describe("parseQuery / parseUrl", () => {
  it("handles repeated keys, + and empty values", () => {
    const p = parseQuery("?a=1&b=x+y&a=2&c&d=%26");
    expect(p.map((x) => [x.name, x.value, x.count, x.nth])).toEqual([
      ["a", "1", 2, 1], ["b", "x y", 1, 1], ["a", "2", 2, 2], ["c", "", 1, 1], ["d", "&", 1, 1],
    ]);
    expect(paramsToObject(p)).toEqual({ a: ["1", "2"], b: "x y", c: "", d: "&" });
  });
  it("parses the parts of a URL", () => {
    const u = parseUrl("https://user:pw@api.example.com:8443/v1/pay%20now?ref=A%2FB&cb=https%3A%2F%2Fx.com%2Fdone#section")!;
    expect(u.protocol).toBe("https:");
    expect(u.hostname).toBe("api.example.com");
    expect(u.port).toBe("8443");
    expect(u.defaultPort).toBe("443");
    expect(u.username).toBe("user");
    expect(u.pathname).toBe("/v1/pay%20now");
    expect(u.hash).toBe("#section");
    expect(u.params.map((p) => p.value)).toEqual(["A/B", "https://x.com/done"]);
    expect(u.hashParams).toEqual([]);
  });
  it("reads OAuth-style hash parameters", () => {
    const u = parseUrl("https://app.example.com/cb#access_token=abc&state=xyz")!;
    expect(u.hashParams.map((p) => p.name)).toEqual(["access_token", "state"]);
  });
  it("rejects non-URLs", () => {
    expect(parseUrl("hello world")).toBeNull();
    expect(parseUrl("example.com/path")).toBeNull();
    expect(parseUrl("myapp://callback?x=1")!.hostname).toBe("callback");
  });
});

describe("url-encode detect", () => {
  const d = D.detectUrl;
  it("claims URLs and percent-encoded text", () => {
    expect(d("https://example.com/a?x=1&y=2")).toMatchObject({ score: 0.9, note: "URL with 2 query parameters" });
    expect(d("https://example.com")).toMatchObject({ score: 0.9 });
    expect(d("name%3DJohn%20Doe")?.score).toBe(0.7);
    expect(d("hello world")).toBeNull();
    expect(d("100%")).toBeNull();
  });
  it("detects its own sample", () => {
    expect(d(D.SAMPLE_URL)?.score).toBe(0.9);
  });
});
