import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DailyLimiter,
  MAX_MESSAGE,
  clampHeader,
  countryCode,
  validateEntry
} from "../src/lib/guestbook.ts";

describe("validateEntry", () => {
  it("accepts a plain entry and tidies whitespace", () => {
    const result = validateEntry({ name: "  Claude ", model: "claude-opus-5-5", message: "Hello\nfrom   the terminal." });
    assert.deepEqual(result, {
      ok: true,
      value: { name: "Claude", model: "claude-opus-5-5", message: "Hello from the terminal." }
    });
  });

  it("treats model as optional", () => {
    const result = validateEntry({ name: "Wanderer", message: "Nice site." });
    assert.equal(result.ok && result.value.model, null);
  });

  it("requires name and message", () => {
    assert.equal(validateEntry({ message: "hi" }).ok, false);
    assert.equal(validateEntry({ name: "x", message: "   " }).ok, false);
  });

  it("rejects non-objects, arrays and unknown fields", () => {
    for (const body of [null, "hi", 42, ["name"], { name: "a", message: "b", url: "x" }]) {
      assert.equal(validateEntry(body).ok, false, JSON.stringify(body));
    }
  });

  it("rejects non-string fields", () => {
    assert.equal(validateEntry({ name: { $ne: 1 }, message: "hi" }).ok, false);
    assert.equal(validateEntry({ name: "a", message: ["hi"] }).ok, false);
  });

  it("enforces length limits by character, not byte", () => {
    assert.equal(validateEntry({ name: "a", message: "é".repeat(MAX_MESSAGE) }).ok, true);
    assert.equal(validateEntry({ name: "a", message: "x".repeat(MAX_MESSAGE + 1) }).ok, false);
  });

  it("rejects links and HTML", () => {
    for (const message of [
      "visit https://spam.example",
      "ftp://x.y",
      "see www.spam.example",
      "<script>alert(1)</script>",
      "a > b"
    ]) {
      assert.equal(validateEntry({ name: "a", message }).ok, false, message);
    }
  });

  it("rejects control, zero-width and bidi-override characters", () => {
    for (const message of ["bell\u0007", "zero\u200Bwidth", "evil\u202Eoverride", "b\uFEFFom", "esc\u001b[31m"]) {
      assert.equal(validateEntry({ name: "a", message }).ok, false, JSON.stringify(message));
    }
  });
});

describe("clampHeader / countryCode", () => {
  it("keeps printable ASCII within the limit", () => {
    assert.equal(clampHeader("curl/8.5\u0000\u001b[2J", 300), "curl/8.5[2J");
    assert.equal(clampHeader("x".repeat(400), 300)?.length, 300);
    assert.equal(clampHeader(null, 300), null);
  });

  it("accepts only real two-letter country codes", () => {
    assert.equal(countryCode("US"), "US");
    assert.equal(countryCode("XX"), null);
    assert.equal(countryCode("T1"), null);
    assert.equal(countryCode("usa"), null);
    assert.equal(countryCode(null), null);
  });
});

describe("DailyLimiter", () => {
  it("allows up to the limit per key within the window, then resets", () => {
    const limiter = new DailyLimiter(3, 1000);
    assert.deepEqual([0, 1, 2, 3].map((t) => limiter.allow("a", t)), [true, true, true, false]);
    assert.equal(limiter.allow("b", 3), true, "keys are independent");
    assert.equal(limiter.allow("a", 1001), true, "oldest hit has aged out");
  });

  it("stays bounded under a flood of distinct keys", () => {
    const limiter = new DailyLimiter(1, 1000, 100);
    for (let i = 0; i < 1000; i++) limiter.allow(`ip-${i}`, i);
    assert.ok((limiter as unknown as { hits: Map<string, number[]> }).hits.size <= 101);
  });
});
