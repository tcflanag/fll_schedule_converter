import { describe, expect, it } from "vitest";
import type { ScheduleRecord } from "./types";
import { getTeamNameOptions, resolveTeamNames } from "./team-names";

function record(type: string, teamNumber: string, teamName: string): ScheduleRecord {
  return {
    eventName: "Regional",
    type,
    date: "12/05/2026",
    startTime: "9:30 AM",
    endTime: "9:35 AM",
    location: "Table 1",
    teamNumber,
    teamName,
    sourceFile: "schedule.xlsx",
  };
}

describe("team name corrections", () => {
  it("applies one correction to practice, match, and judging rows without mutating source records", () => {
    const records = [
      record("Practice", "12345", "Old Spelling"),
      record("Official Match 1", "12345", "Old Spelling"),
      record("Judging", "12345", "Old Spelling"),
      record("Practice", "67890", "Other Team"),
    ];
    const corrections = new Map([["12345", "Correct Spelling"]]);

    expect(resolveTeamNames(records, corrections).map(({ teamName }) => teamName)).toEqual([
      "Correct Spelling",
      "Correct Spelling",
      "Correct Spelling",
      "Other Team",
    ]);
    expect(records.map(({ teamName }) => teamName)).toEqual([
      "Old Spelling",
      "Old Spelling",
      "Old Spelling",
      "Other Team",
    ]);
  });

  it("lists every team once and returns to source names when a correction is reset", () => {
    const records = [
      record("Practice", "12345", "First Name"),
      record("Official Match 1", "12345", "First Name"),
      record("Judging", "67890", "Second Name"),
    ];
    const corrections = new Map([
      ["12345", "Corrected Name"],
      ["67890", "Other Corrected Name"],
    ]);

    expect(getTeamNameOptions(records)).toEqual([
      { teamNumber: "12345", sourceName: "First Name" },
      { teamNumber: "67890", sourceName: "Second Name" },
    ]);
    expect(resolveTeamNames(records, corrections)[0].teamName).toBe("Corrected Name");

    corrections.delete("12345");
    expect(resolveTeamNames(records, corrections).map(({ teamName }) => teamName)).toEqual([
      "First Name",
      "First Name",
      "Other Corrected Name",
    ]);

    corrections.clear();
    expect(resolveTeamNames(records, corrections).map(({ teamName }) => teamName)).toEqual([
      "First Name",
      "First Name",
      "Second Name",
    ]);
  });
});
