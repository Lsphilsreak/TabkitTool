import { describe, expect, it } from "vitest";
import { createVault, entryAad, open, passphraseScore, seal, unlockVault, WrongPassphrase, checkKey } from "./vault";
import { deviceLabel, MAX_TEXT, shouldRecord } from "./history";

// Fewer PBKDF2 rounds keep the tests fast; the app uses 600,000.
const FAST = 1000;

describe("history vault (end-to-end encryption)", () => {
  it("unlocks with the right passphrase and rejects a wrong one", async () => {
    const { key, params } = await createVault("user-1", "correct horse battery staple", FAST);
    expect(params.iterations).toBe(FAST);
    expect(await checkKey("user-1", key, params)).toBe(true);
    await expect(unlockVault("user-1", "correct horse battery staple", params)).resolves.toBeTruthy();
    await expect(unlockVault("user-1", "wrong passphrase", params)).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it("binds the vault check to its user", async () => {
    const { params } = await createVault("user-1", "same passphrase here", FAST);
    await expect(unlockVault("user-2", "same passphrase here", params)).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it("round-trips an entry, with a fresh IV each time", async () => {
    const { key } = await createVault("u", "passphrase for tests", FAST);
    const payload = { tool: "json-formatter", text: '{"amount":"12.50","note":"សួស្តី"}', device: "Chrome on Mac" };
    const a = await seal(key, payload, entryAad("u", "id-1"));
    const b = await seal(key, payload, entryAad("u", "id-1"));
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toContain("amount");
    expect(await open(key, a, entryAad("u", "id-1"))).toEqual(payload);
  });

  it("refuses a ciphertext moved to another row or user", async () => {
    const { key } = await createVault("u", "passphrase for tests", FAST);
    const sealed = await seal(key, { tool: "t", text: "x", device: "d" }, entryAad("u", "id-1"));
    await expect(open(key, sealed, entryAad("u", "id-2"))).rejects.toThrow();
    await expect(open(key, sealed, entryAad("other", "id-1"))).rejects.toThrow();
  });

  it("rates long passphrases as strong", () => {
    expect(passphraseScore("")).toBe(0);
    expect(passphraseScore("abc")).toBe(0);
    expect(passphraseScore("Tr0ub4dor&3")).toBeGreaterThanOrEqual(2);
    expect(passphraseScore("correct horse battery staple")).toBe(4);
  });
});

describe("what history saves", () => {
  const base = { initial: "sample", handedOver: false, userMade: true, secret: false };
  it("saves what the user typed", () => {
    expect(shouldRecord("hello", base, false)).toBe(true);
  });
  it("skips samples and anything the user didn't make", () => {
    expect(shouldRecord("sample", { ...base, userMade: false }, false)).toBe(false);
    expect(shouldRecord("example shown by a mode switch", { ...base, userMade: false }, false)).toBe(false);
  });
  it("saves text handed over from the home page or reopened from history", () => {
    expect(shouldRecord("pasted", { ...base, initial: "pasted", handedOver: true, userMade: false }, false)).toBe(true);
  });
  it("skips blank and huge inputs", () => {
    expect(shouldRecord("   \n", base, false)).toBe(false);
    expect(shouldRecord("x".repeat(MAX_TEXT + 1), base, false)).toBe(false);
  });
  it("skips secrets unless allowed", () => {
    expect(shouldRecord("eyJhbGciOi.x.y", { ...base, secret: true }, false)).toBe(false);
    expect(shouldRecord("eyJhbGciOi.x.y", { ...base, secret: true }, true)).toBe(true);
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----";
    expect(shouldRecord(pem, base, false)).toBe(false);
    expect(shouldRecord("-----BEGIN PRIVATE KEY-----\nMII", base, false)).toBe(false);
    expect(shouldRecord("-----BEGIN PUBLIC KEY-----\nMII", base, false)).toBe(true);
    expect(shouldRecord(pem, base, true)).toBe(true);
  });
  it("names the device", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Edge on Windows");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36")).toBe("Chrome on Mac");
  });
});
