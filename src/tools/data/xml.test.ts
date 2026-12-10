import { describe, expect, it } from "vitest";
import { buildTree, formatXml, minifyXml, soapInfo, tokenize, validateXml, XmlError, xmlStats } from "./xml";
import { XML_SAMPLE } from "./XmlFormatter";

const fmt = (s: string, wrap = 0) => formatXml(s, { indent: "  ", wrapAttributes: wrap });

describe("formatXml", () => {
  it("indents nested elements and keeps text-only elements on one line", () => {
    expect(fmt("<a><b>hi</b><c><d>x</d></c></a>")).toBe("<a>\n  <b>hi</b>\n  <c>\n    <d>x</d>\n  </c>\n</a>");
  });

  it("keeps the declaration, comments, CDATA, PIs and DOCTYPE", () => {
    const src = '<?xml version="1.0"?><!DOCTYPE note [<!ENTITY w "World">]><!-- top --><note><?php echo 1; ?><t><![CDATA[a < b && c]]></t><m>Hello &w;</m></note>';
    expect(fmt(src)).toBe([
      '<?xml version="1.0"?>',
      '<!DOCTYPE note [<!ENTITY w "World">]>',
      "<!-- top -->",
      "<note>",
      "  <?php echo 1; ?>",
      "  <t><![CDATA[a < b && c]]></t>",
      "  <m>Hello &w;</m>",
      "</note>",
    ].join("\n"));
  });

  it("keeps attributes, their quotes and self-closing tags", () => {
    expect(fmt(`<a x='1'   y="it's"><b/><c  z="2" /></a>`)).toBe(`<a x='1' y="it's">\n  <b/>\n  <c z="2"/>\n</a>`);
  });

  it("handles > inside attribute values", () => {
    expect(fmt('<a expr="x > 1"><b/></a>')).toBe('<a expr="x > 1">\n  <b/>\n</a>');
  });

  it("keeps empty elements as open/close pairs", () => {
    expect(fmt("<a><b></b><c>   </c></a>")).toBe("<a>\n  <b></b>\n  <c></c>\n</a>");
  });

  it("re-indents already formatted XML the same way", () => {
    const once = fmt(XML_SAMPLE);
    expect(fmt(once)).toBe(once);
    expect(formatXml(once, { indent: "    " }).split("\n")[2]).toMatch(/^ {4}<soapenv:Header>/);
  });

  it("puts each attribute on its own line when a tag is long", () => {
    const out = fmt('<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:acc="http://bank.example.com/core/account/v1"><soap:Body/></soap:Envelope>', 100);
    const lines = out.split("\n");
    expect(lines[0]).toBe('<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"');
    expect(lines[1]).toBe('               xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"');
    expect(lines[3]).toBe("  <soap:Body/>");
  });

  it("respects xml:space=preserve", () => {
    expect(fmt('<a><pre xml:space="preserve">  x\n   y </pre></a>')).toBe('<a>\n  <pre xml:space="preserve">  x\n   y </pre>\n</a>');
  });

  it("puts mixed content on separate lines", () => {
    expect(fmt("<p>Hello <b>world</b> again</p>")).toBe("<p>\n  Hello\n  <b>world</b>\n  again\n</p>");
  });

  it("ignores a BOM and uses tabs", () => {
    expect(formatXml("﻿<a><b>1</b></a>", { indent: "\t" })).toBe("<a>\n\t<b>1</b>\n</a>");
  });
});

describe("minifyXml", () => {
  it("removes whitespace between tags only", () => {
    expect(minifyXml("<a>\n  <b> x y </b>\n  <!-- c -->\n</a>")).toBe("<a><b> x y </b><!-- c --></a>");
  });
  it("can remove comments", () => {
    expect(minifyXml("<a>\n  <!-- c -->\n  <b/>\n</a>", { removeComments: true })).toBe("<a><b/></a>");
  });
  it("formatting a minified document gives back the formatted one", () => {
    const pretty = fmt(XML_SAMPLE);
    expect(fmt(minifyXml(pretty))).toBe(pretty);
  });
});

describe("tokenizer errors", () => {
  const e = (s: string) => { try { tokenize(s); } catch (x) { return x as XmlError; } throw new Error("no error"); };
  it("reports unterminated comments and tags with a position", () => {
    expect(e("<a>\n<!-- x").message).toMatch(/comment is not closed/);
    expect(e("<a>\n<!-- x").line).toBe(2);
    expect(e('<a x="1"').message).toMatch(/not closed/);
    expect(e("<a><![CDATA[x</a>").message).toMatch(/CDATA/);
  });
});

describe("validateXml", () => {
  it("accepts valid XML", () => {
    expect(validateXml(XML_SAMPLE)).toBeNull();
  });
  it("gives line and column for mismatched tags", () => {
    const r = validateXml("<a>\n  <b>x</c>\n</a>");
    expect(r).toBeInstanceOf(XmlError);
    expect(r!.line).toBe(2);
    expect(r!.message).toMatch(/closing tag/);
  });
  it("rejects several root elements", () => {
    expect(validateXml("<a/><b/>")).not.toBeNull();
  });
});

describe("SOAP and stats", () => {
  it("reads the SOAP version and operation", () => {
    expect(soapInfo(buildTree(tokenize(XML_SAMPLE)))).toEqual({ version: "1.1", hasHeader: true, operation: "acc:GetBalanceResponse", fault: null });
  });
  it("reads a SOAP 1.1 fault", () => {
    const f = '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><faultcode>s:Server</faultcode><faultstring>Account not found</faultstring></s:Fault></s:Body></s:Envelope>';
    expect(soapInfo(buildTree(tokenize(f)))?.fault).toEqual({ code: "s:Server", message: "Account not found" });
  });
  it("reads a SOAP 1.2 fault", () => {
    const f = '<env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope"><env:Body><env:Fault><env:Code><env:Value>env:Sender</env:Value></env:Code><env:Reason><env:Text xml:lang="en">Bad PIN</env:Text></env:Reason></env:Fault></env:Body></env:Envelope>';
    expect(soapInfo(buildTree(tokenize(f)))).toMatchObject({ version: "1.2", fault: { code: "env:Sender", message: "Bad PIN" } });
  });
  it("ignores non-SOAP XML", () => {
    expect(soapInfo(buildTree(tokenize("<a/>")))).toBeNull();
  });
  it("counts elements, attributes and depth", () => {
    expect(xmlStats(buildTree(tokenize('<a xmlns="x" k="1"><b><c j="2"/></b><!-- n --></a>')))).toEqual({ elements: 3, attributes: 2, depth: 3, comments: 1 });
  });
});
