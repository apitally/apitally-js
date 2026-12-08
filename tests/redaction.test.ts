import { describe, expect, it } from "vitest";
import { setConfig } from "../src/config.js";
import { REDACTED, Redaction } from "../src/redaction.js";
import { WRITE_TOKEN } from "./utils.js";

describe("redaction", () => {
  it("masks default and user-configured query params in bare query strings, request targets, and full URLs", () => {
    setConfig({ writeToken: WRITE_TOKEN, maskQueryParams: [/^custom_id$/] });
    const redaction = new Redaction();
    expect(
      redaction.redactQueryParams(
        "user=alice&apiKey=abc123&api_key=k1&PASSWORD=hunter2&custom_id=7&CUSTOM_ID=8&redirect=https://app.example/cb?state=1",
      ),
    ).toBe(
      "user=alice&apiKey=%5BREDACTED%5D&api_key=%5BREDACTED%5D&PASSWORD=%5BREDACTED%5D&custom_id=%5BREDACTED%5D&CUSTOM_ID=8&redirect=https%3A%2F%2Fapp.example%2Fcb%3Fstate%3D1",
    );
    expect(redaction.redactQueryParams("/items?secret=1&q=2", false)).toBe(
      "/items?secret=%5BREDACTED%5D&q=2",
    );
    expect(redaction.redactQueryParams("https://example.com/items?token=x", false)).toBe(
      "https://example.com/items?token=%5BREDACTED%5D",
    );
    expect(
      redaction.redactQueryParams(
        "https://bucket.s3.amazonaws.com/file?X-Amz-Credential=c&X-Amz-Signature=s&sig=a&design=1",
        false,
      ),
    ).toBe(
      "https://bucket.s3.amazonaws.com/file?X-Amz-Credential=%5BREDACTED%5D&X-Amz-Signature=%5BREDACTED%5D&sig=%5BREDACTED%5D&design=1",
    );
  });

  it("preserves query params without a value", () => {
    const redaction = new Redaction();
    expect(redaction.redactQueryParams("/items?debug&x=1", false)).toBe("/items?debug=&x=1");
  });

  it("leaves request targets without a query string unchanged", () => {
    const redaction = new Redaction();
    expect(redaction.redactQueryParams("/items", false)).toBe("/items");
    expect(redaction.redactQueryParams("/items/key=value", false)).toBe("/items/key=value");
  });

  it("redacts scalar and list header values matching default and user-configured patterns", () => {
    setConfig({ writeToken: WRITE_TOKEN, maskHeaders: [/^X-Internal-ID$/i] });
    const redaction = new Redaction();
    expect(redaction.redactHeaderValue("content-type", ["application/json"])).toEqual([
      "application/json",
    ]);
    expect(redaction.redactHeaderValue("x-api-key", ["abc", "def"])).toEqual([REDACTED]);
    expect(redaction.redactHeaderValue("authorization", "Bearer xyz")).toBe(REDACTED);
    expect(redaction.redactHeaderValue("x_internal_id", ["1"])).toEqual([REDACTED]);
    expect(redaction.redactHeaderValue("x_api_key", ["ghi"])).toEqual([REDACTED]);
  });

  it("applies query param redaction to Location and Content-Location header values", () => {
    const redaction = new Redaction();
    expect(redaction.redactHeaderValue("Location", "/callback?token=secret&ok=1")).toBe(
      "/callback?token=%5BREDACTED%5D&ok=1",
    );
    expect(
      redaction.redactHeaderValue("Content-Location", ["https://example.com/item?api-key=secret"]),
    ).toEqual(["https://example.com/item?api-key=%5BREDACTED%5D"]);
  });

  it("masks nested JSON body fields matching default and user-configured patterns, leaving other fields untouched", () => {
    setConfig({ writeToken: WRITE_TOKEN, maskBodyFields: [/^nickname$/g] });
    const redaction = new Redaction();
    const body = Buffer.from(
      JSON.stringify(
        {
          user: { Password: "hunter2", nickname: "ace", age: 30 },
          items: [{ token: "t1" }, { token: 123 }],
          card_number: "4111111111111111",
          auth: { nested: "keep" },
          note: "hi",
          nickname: "second",
        },
        null,
        2,
      ),
    );
    expect(redaction.redactBody(body)).toBe(
      JSON.stringify({
        user: { Password: REDACTED, nickname: REDACTED, age: 30 },
        items: [{ token: REDACTED }, { token: 123 }],
        card_number: REDACTED,
        auth: { nested: "keep" },
        note: "hi",
        nickname: REDACTED,
      }),
    );
  });

  it("returns a non-JSON text body as text without field redaction", () => {
    const redaction = new Redaction();
    expect(redaction.redactBody(Buffer.from("password=hunter2"))).toBe("password=hunter2");
  });

  it("passes a non-UTF-8 body through as bytes without field redaction", () => {
    const redaction = new Redaction();
    const body = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xfe]);
    const result = redaction.redactBody(body);
    expect(Buffer.isBuffer(result)).toBe(true);
    expect(result).toEqual(body);
  });
});
