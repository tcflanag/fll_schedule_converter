import { describe, expect, it } from "vitest";
import { buildCsv, csvFilename } from "./csv";
import type { ScheduleRecord } from "./types";

const record = (type: string): ScheduleRecord => ({
  eventName: "Regional",
  type,
  date: "12/05/2026",
  startTime: "9:30 AM",
  endTime: "9:35 AM",
  location: "Table 1",
  teamNumber: "12345",
  teamName: "Old Spelling",
  sourceFile: "schedule.xlsx",
});

describe("buildCsv team name corrections", () => {
  it("serializes the corrected name for every row of a team", () => {
    const csv = buildCsv(
      [record("Practice"), record("Official Match 1"), record("Judging")],
      undefined,
      new Map([["12345", "Correct Spelling"]]),
    );

    expect(csv.match(/"12345","Correct Spelling"/g)).toHaveLength(3);
    expect(csv).not.toContain("Old Spelling");
  });
});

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
