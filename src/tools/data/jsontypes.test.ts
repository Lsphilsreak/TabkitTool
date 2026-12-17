import { describe, expect, it } from "vitest";
import { parseJson } from "./json";
import { camel, pascal, singular, toKotlin, toTypeScript } from "./jsontypes";

const json = (s: string) => parseJson(s, { lossless: true }).value;
const TS = { rootName: "Root", style: "interface" as const, optional: true, exported: true, readonly: false };
const KT = { rootName: "Root", library: "kotlinx" as const, optional: true };

const SAMPLE = `{
  "id": 42,
  "merchant_name": "Coffee Corner",
  "amount": 4.5,
  "big": 9007199254740993,
  "paid": true,
  "note": null,
  "tags": ["a", "b"],
  "address": { "city": "Phnom Penh", "zip": "12000" },
  "items": [
    { "sku": "A1", "qty": 1 },
    { "sku": "B2", "qty": 2, "discount": 0.5 }
  ],
  "first-name": "Dara"
}`;

describe("names", () => {
  it("makes Pascal, camel and singular names", () => {
    expect(pascal("merchant_name")).toBe("MerchantName");
    expect(pascal("first-name")).toBe("FirstName");
    expect(camel("MerchantID")).toBe("merchantId");
    expect(singular("categories")).toBe("category");
    expect(singular("addresses")).toBe("address");
    expect(singular("items")).toBe("item");
    expect(singular("data")).toBe("dataItem");
  });
});

describe("toTypeScript", () => {
  it("writes interfaces with optional and nullable fields", () => {
    expect(toTypeScript(json(SAMPLE), TS)).toBe(`export interface Root {
  id: number;
  merchant_name: string;
  amount: number;
  big: number;
  paid: boolean;
  note: null;
  tags: string[];
  address: Address;
  items: Item[];
  "first-name": string;
}

export interface Address {
  city: string;
  zip: string;
}

export interface Item {
  sku: string;
  qty: number;
  discount?: number;
}
`);
  });
  it("handles a root array, mixed types and type aliases", () => {
    const out = toTypeScript(json(`[{"a": 1, "b": "x"}, {"a": "two", "b": null}]`), { ...TS, style: "type", rootName: "Row" });
    expect(out).toBe(`export type RowList = Row[];

export type Row = {
  a: number | string;
  b: string | null;
};
`);
  });
  it("rejects primitives", () => {
    expect(() => toTypeScript(json("42"), TS)).toThrow(/object/);
  });
});

describe("toKotlin", () => {
  it("writes kotlinx data classes with SerialName where needed", () => {
    const out = toKotlin(json(SAMPLE), KT);
    expect(out).toContain("import kotlinx.serialization.Serializable");
    expect(out).toContain(`@Serializable
data class Root(
    val id: Int,
    @SerialName("merchant_name") val merchantName: String,
    val amount: Double,
    val big: Long,
    val paid: Boolean,
    val note: JsonElement? = null,
    val tags: List<String>,
    val address: Address,
    val items: List<Item>,
    @SerialName("first-name") val firstName: String,
)`);
    expect(out).toContain("    val discount: Double? = null,");
    expect(out).toContain("import kotlinx.serialization.json.JsonElement");
  });
  it("supports Gson and Moshi annotations and keyword names", () => {
    const g = toKotlin(json(`{"user_id": 1, "class": "x"}`), { ...KT, library: "gson" });
    expect(g).toContain(`@SerializedName("user_id") val userId: Int,`);
    expect(g).toContain("val `class`: String,");
    const m = toKotlin(json(`{"user_id": 1}`), { ...KT, library: "moshi" });
    expect(m).toContain("@JsonClass(generateAdapter = true)");
    expect(m).toContain(`@Json(name = "user_id") val userId: Int,`);
  });
});
