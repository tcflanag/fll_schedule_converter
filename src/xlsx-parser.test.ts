import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseScheduleWorkbook } from "./xlsx-parser";
import { formatTeamCount, getTeamNameOptions } from "./team-names";

function roseburgWorkbook(): XLSX.WorkBook {
  const teams = [
    ["Team Number", "Team Name"],
    [26706, "Fossilized"],
    [26707, "Team 26707"],
    [26708, "Team 26708"],
    [26709, "Team 26709"],
    [26710, "Team 26710"],
    [26711, "Team 26711"],
    [26712, "Team 26712"],
    [26713, "Team 26713"],
    [26714, "Team 26714"],
  ];
  const games: unknown[][] = [
    ["Team Number", "Start Time", "End Time", "Table"],
  ];
  for (let round = 0; round < 4; round += 1) {
    for (let team = 0; team < 9; team += 1) {
      const teamNumber = 26706 + team;
      const startHour = round === 0 ? 9 : 9 + round;
      const startMinute = round === 0 ? 30 + team * 5 : team * 5;
      const minutes = startHour * 60 + startMinute;
      const endMinutes = minutes + 5;
      const time = (totalMinutes: number) => {
        const hour = Math.floor(totalMinutes / 60) % 12 || 12;
        const minute = String(totalMinutes % 60).padStart(2, "0");
        const suffix = totalMinutes < 12 * 60 ? "AM" : "PM";
        return `${hour}:${minute} ${suffix}`;
      };
      games.push([teamNumber, time(minutes), time(endMinutes), `Table ${(team % 3) + 1}`]);
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(games), "Game");
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Team Number", "Team Name"], ...teams.slice(1)]),
    "Team Panel Assignments",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["Event Name", "FIRST LEGO League Qualifying Tournament"],
      ["Location", "Roseburg"],
      ["Event Date", "12/5/2026"],
    ]),
    "Team XRef",
  );
  return workbook;
}

function suppliedRoseburgWorkbook(): XLSX.WorkBook {
  return XLSX.read(
    readFileSync(fileURLToPath(new URL("./fixtures/roseburg-2026-27.xlsx", import.meta.url))),
    { type: "buffer", cellDates: false },
  );
}

describe("parseScheduleWorkbook", () => {
  it("extracts the supplied Roseburg workbook fixture", () => {
    const workbook = suppliedRoseburgWorkbook();
    const result = parseScheduleWorkbook(workbook, "roseburg-2026-27.xlsx");
    const matchRecords = result.records.filter(
      (record) => record.teamNumber !== "" && record.type !== "Judging Session",
    );
    const fossilizedMatches = result.records.filter((record) => record.teamNumber === "26706");
    const judgingSessions = result.records.filter((record) => record.type === "Judging Session");
    expect(result.metadata).toEqual({
      eventName: "FIRST LEGO League Qualifying Tournament - Roseburg",
      date: "12/05/2026",
    });
    expect(new Set(matchRecords.map((record) => record.teamNumber)).size).toBe(9);
    expect(result.records).toHaveLength(45);
    expect(matchRecords).toHaveLength(36);
    for (const teamNumber of new Set(matchRecords.map((record) => record.teamNumber))) {
      expect(matchRecords.filter((record) => record.teamNumber === teamNumber)).toHaveLength(4);
    }
    expect(fossilizedMatches[0]).toMatchObject({
      type: "Practice Match",
      startTime: "9:30 AM",
      endTime: "9:35 AM",
      location: "Table 1",
      teamName: "Fossilized",
    });
    expect(judgingSessions).toHaveLength(9);
    expect(new Set(judgingSessions.map((record) => record.teamNumber)).size).toBe(9);
    expect(result.records.some((record) =>
      ["Opening Ceremony", "Closing Ceremony"].includes(record.type),
    )).toBe(false);
    expect(judgingSessions.find((record) => record.teamNumber === "26706")).toMatchObject({
      startTime: "10:15 AM",
      endTime: "10:45 AM",
      location: "Panel A",
      teamName: "Fossilized",
    });
  });

  it("omits ceremony rows even when the workbook has ceremony times", () => {
    const workbook = suppliedRoseburgWorkbook();
    workbook.Sheets.Game.A12 = { t: "n", v: 0.4 };
    workbook.Sheets.Game.A40 = { t: "n", v: 0.75 };

    const result = parseScheduleWorkbook(workbook, "roseburg.xlsx");

    expect(result.records.some((record) => record.type === "Opening Ceremony")).toBe(false);
    expect(result.records.some((record) => record.type === "Closing Ceremony")).toBe(false);
    expect(result.records).toHaveLength(45);
    expect(result.records.filter((record) => record.type === "Judging Session")).toHaveLength(9);
    expect(result.records.filter((record) => record.type !== "Judging Session")).toHaveLength(36);
  });

  it("extracts the Roseburg workbook shape, cached assignments, team names, and metadata", () => {
    const result = parseScheduleWorkbook(roseburgWorkbook(), "roseburg.xlsx");
    const teamOptions = getTeamNameOptions(result.records);
    const firstTeam = result.records.filter((record) => record.teamNumber === "26706");

    expect(teamOptions).toHaveLength(9);
    expect(formatTeamCount(teamOptions)).toBe("9");
    expect(teamOptions.map(({ sourceName }) => sourceName)).toContain("Fossilized");
    expect(teamOptions.map(({ sourceName }) => sourceName)).not.toContain("[object Object]");
    expect(result.metadata).toEqual({
      eventName: "FIRST LEGO League Qualifying Tournament - Roseburg",
      date: "12/05/2026",
    });
    expect(new Set(result.records.map((record) => record.teamNumber)).size).toBe(9);
    expect(result.records).toHaveLength(36);
    expect(firstTeam[0]).toMatchObject({
      type: "Practice Match",
      startTime: "9:30 AM",
      endTime: "9:35 AM",
      location: "Table 1",
      teamName: "Fossilized",
    });
    expect(firstTeam.map((record) => record.type)).toEqual([
      "Practice Match",
      "Official Match 1",
      "Official Match 2",
      "Official Match 3",
    ]);
  });

  it("keeps team numbers and schedule rows when a team name is blank", () => {
    const workbook = roseburgWorkbook();
    workbook.Sheets["Team Panel Assignments"] = XLSX.utils.aoa_to_sheet([
      ["Team Number", "Team Name", "Panel"],
      [26706, "Fossilized", "A"],
      [26707, null, "B"],
      [26708, "Team 26708", "A"],
      [26709, "Team 26709", "B"],
      [26710, "Team 26710", "A"],
      [26711, "Team 26711", "B"],
      [26712, "Team 26712", "A"],
      [26713, "Team 26713", "B"],
      [26714, "Team 26714", "A"],
    ]);

    const result = parseScheduleWorkbook(workbook, "blank-name.xlsx");
    const blankNameTeam = result.records.filter((record) => record.teamNumber === "26707");

    expect(blankNameTeam).not.toHaveLength(0);
    expect(blankNameTeam[0]).toMatchObject({
      teamNumber: "26707",
      teamName: "",
    });
    expect(new Set(result.records.map((record) => record.teamNumber)).has("26707")).toBe(true);
  });

  it("reports missing required worksheets and metadata instead of returning empty results", () => {
    const missingSheet = XLSX.utils.book_new();
    expect(() => parseScheduleWorkbook(missingSheet, "missing.xlsx")).toThrow(
      /missing the required "Game" worksheet/,
    );

    const missingMetadata = roseburgWorkbook();
    missingMetadata.Sheets["Team XRef"] = XLSX.utils.aoa_to_sheet([["Location", "Roseburg"]]);
    expect(() => parseScheduleWorkbook(missingMetadata, "no-date.xlsx")).toThrow(/event date/);
  });

  it("uses cached numeric Excel times and dates without evaluating formulas", () => {
    const workbook = roseburgWorkbook();
    const game = workbook.Sheets.Game;
    const eventMetadata = workbook.Sheets["Team XRef"];
    game.B2 = { t: "n", v: 0.3958333333, f: "TIME(9,30,0)" };
    game.C2 = { t: "n", v: 0.3993055556, f: "TIME(9,35,0)" };
    eventMetadata.B3 = { t: "n", v: 46361, f: "DATE(2026,12,5)" };

    const result = parseScheduleWorkbook(workbook, "roseburg.xlsx");
    expect(result.records[0]).toMatchObject({
      date: "12/05/2026",
      startTime: "9:30 AM",
      endTime: "9:35 AM",
    });
  });
});
