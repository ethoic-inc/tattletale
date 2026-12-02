import { describe, expect, it } from "vitest";
import { parseReport, scoreAutomation } from "../src/automation";

describe("scoreAutomation", () => {
  const person = { mouseDowns: 4, teleportClicks: 0, centredClicks: 0, bulkInputs: 0, machineTyping: 0 };

  it("passes a person's input", () => {
    expect(scoreAutomation(person)).toEqual({ fingerprint: false, behavior: 0, automated: false });
  });

  it("flags the fingerprint on its own", () => {
    expect(scoreAutomation({ ...person, webdriver: true }).automated).toBe(true);
    expect(scoreAutomation({ ...person, headlessHints: 1 }).automated).toBe(true);
  });

  it("needs two behavior tells", () => {
    expect(scoreAutomation({ ...person, bulkInputs: 1 })).toMatchObject({ behavior: 1, automated: false });
    expect(scoreAutomation({ mouseDowns: 1, teleportClicks: 1, centredClicks: 1 })).toMatchObject({ behavior: 2, automated: true });
    expect(scoreAutomation({ bulkInputs: 2, machineTyping: 1 })).toMatchObject({ behavior: 2, automated: true });
  });

  it("catches an agent that only reads, after two silent page changes", () => {
    expect(scoreAutomation({ silentNavs: 1 })).toMatchObject({ behavior: 1, automated: false });
    expect(scoreAutomation({ silentNavs: 2 })).toMatchObject({ behavior: 2, automated: true });
    expect(scoreAutomation({ silentNavs: 1, bulkInputs: 1 }).automated).toBe(true);
  });

  it("does not call a few teleported clicks among many automated", () => {
    expect(scoreAutomation({ mouseDowns: 5, teleportClicks: 2, centredClicks: 1 }).behavior).toBe(0);
  });

  it("treats no input as no evidence", () => {
    expect(scoreAutomation({}).automated).toBe(false);
    expect(parseReport("not json")).toEqual({});
    expect(parseReport(null)).toEqual({});
  });
});
