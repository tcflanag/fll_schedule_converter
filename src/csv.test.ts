import { describe, expect, it } from "vitest";
import { csvFilename } from "./csv";

describe("csvFilename", () => {
  it("uses the event name as the CSV filename", () => {
    expect(csvFilename("FIRST LEGO League Qualifying Tournament - Hillsboro"))
      .toBe("FIRST LEGO League Qualifying Tournament - Hillsboro.csv");
  });

  it("uses an edited custom event name", () => {
    expect(csvFilename("  Custom Regional Event  ")).toBe("Custom Regional Event.csv");
  });

  it("replaces invalid filename characters and path separators", () => {
    expect(csvFilename(' Regional / Event: "Final"? '))
      .toBe("Regional - Event- -Final--.csv");
  });

  it("falls back to a safe name when the event name is empty", () => {
    expect(csvFilename(" \t ")).toBe("fll-schedule.csv");
  });

  it("does not append the CSV extension more than once", () => {
    expect(csvFilename("Regional Event.CSV")).toBe("Regional Event.csv");
  });
});
