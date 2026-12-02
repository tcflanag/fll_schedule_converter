import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseScheduleWorkbook } from "./xlsx-parser";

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

describe("parseScheduleWorkbook", () => {
  it("extracts the supplied Roseburg workbook fixture", () => {
    const workbook = XLSX.read(
      readFileSync(fileURLToPath(new URL("./fixtures/roseburg-2026-27.xlsx", import.meta.url))),
      { type: "buffer", cellDates: false },
    );
    const result = parseScheduleWorkbook(workbook, "roseburg-2026-27.xlsx");
    const fossilizedMatches = result.records.filter((record) => record.teamNumber === "26706");

    expect(result.metadata).toEqual({
      eventName: "FIRST LEGO League Qualifying Tournament - Roseburg",
      date: "12/05/2026",
    });
    expect(new Set(result.records.map((record) => record.teamNumber)).size).toBe(9);
    expect(result.records).toHaveLength(36);
    for (const teamNumber of new Set(result.records.map((record) => record.teamNumber))) {
      expect(result.records.filter((record) => record.teamNumber === teamNumber)).toHaveLength(4);
    }
    expect(fossilizedMatches[0]).toMatchObject({
      type: "Practice Match",
      startTime: "9:30 AM",
      endTime: "9:35 AM",
      location: "Table 1",
      teamName: "Fossilized",
    });
  });

  it("extracts the Roseburg workbook shape, cached assignments, team names, and metadata", () => {
    const result = parseScheduleWorkbook(roseburgWorkbook(), "roseburg.xlsx");
    const firstTeam = result.records.filter((record) => record.teamNumber === "26706");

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
