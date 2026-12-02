import { describe, expect, it } from "vitest";
import { headlessHints, runIdFromLocation } from "../src/tw";

describe("runIdFromLocation", () => {
  it("reads a well-formed run id", () => {
    expect(runIdFromLocation("?run=playwright-claude-01")).toBe("playwright-claude-01");
  });
  it("ignores missing or malformed ids", () => {
    expect(runIdFromLocation("")).toBeNull();
    expect(runIdFromLocation("?run=Bad<script>")).toBeNull();
    expect(runIdFromLocation(`?run=${"a".repeat(41)}`)).toBeNull();
  });
});

describe("headlessHints", () => {
  const nav = (userAgent: string, languages: string[], plugins: number) =>
    ({ userAgent, languages, plugins: { length: plugins } }) as unknown as Navigator;

  it("finds none in an ordinary desktop browser", () => {
    expect(headlessHints(nav("Mozilla/5.0 Chrome/140", ["en-US"], 5), { outerWidth: 1440, outerHeight: 900 })).toBe(0);
  });
  it("counts every hint in a bare headless browser", () => {
    expect(headlessHints(nav("Mozilla/5.0 HeadlessChrome/140", [], 0), { outerWidth: 0, outerHeight: 0 })).toBe(4);
  });
});
