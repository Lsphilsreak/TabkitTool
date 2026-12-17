import { describe, expect, it } from "vitest";
import { emailPayload, payloadWarnings, phonePayload, smsPayload, urlPayload, vcardPayload, wifiPayload } from "./qrpayload";

describe("QR payloads", () => {
  it("builds Wi-Fi strings with escaping", () => {
    expect(wifiPayload({ ssid: "Office", password: "p@ss;word", security: "WPA", hidden: false })).toBe("WIFI:T:WPA;S:Office;P:p@ss\\;word;;");
    expect(wifiPayload({ ssid: "Café:Guest", password: "x", security: "nopass", hidden: true })).toBe("WIFI:T:nopass;S:Café\\:Guest;H:true;;");
  });
  it("builds a vCard", () => {
    const v = vcardPayload({ first: "Dara", last: "Sok", phone: "+855 12 345 678", email: "dara@example.com", org: "Bank, Ltd", title: "", url: "" });
    expect(v.split("\n")).toEqual([
      "BEGIN:VCARD", "VERSION:3.0", "N:Sok;Dara;;;", "FN:Dara Sok", "ORG:Bank\\, Ltd", "TEL;TYPE=CELL:+85512345678", "EMAIL:dara@example.com", "END:VCARD",
    ]);
  });
  it("builds email, SMS, phone and URL payloads", () => {
    expect(emailPayload({ to: "a@b.kh", subject: "Hi there", body: "" })).toBe("mailto:a@b.kh?subject=Hi%20there");
    expect(smsPayload({ phone: "+855 12-345-678", message: "Paid" })).toBe("SMSTO:+85512345678:Paid");
    expect(phonePayload("012 345 678")).toBe("tel:012345678");
    expect(urlPayload("example.com/pay")).toBe("https://example.com/pay");
    expect(urlPayload("http://x.kh")).toBe("http://x.kh");
  });
  it("warns about incomplete input", () => {
    expect(payloadWarnings("url", "https://nope")).toHaveLength(1);
    expect(payloadWarnings("url", "https://ok.kh/a")).toHaveLength(0);
    expect(payloadWarnings("email", "mailto:")).toHaveLength(1);
    expect(payloadWarnings("sms", "SMSTO::hi")).toHaveLength(1);
  });
});
