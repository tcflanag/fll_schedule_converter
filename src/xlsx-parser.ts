import * as XLSX from "xlsx";
import type { EventMetadata, ScheduleRecord } from "./types";

type MatchRow = {
  teamNumber: string;
  startTime: string;
  endTime: string;
  location: string;
  order: number;
  startMinutes: number;
};

type TeamInfo = {
  name: string;
  panel: string;
};

const TEAM_NUMBER_HEADERS = new Set(["team", "teamnumber", "teamno", "teamid"]);
const TEAM_NAME_HEADERS = new Set(["teamname", "name"]);
const LOCATION_LABELS = new Set([
  "location",
  "eventlocation",
  "venue",
  "eventvenue",
  "city",
  "eventcity",
  "site",
  "eventsite",
]);

function normalizeHeader(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function rowsForSheet(workbook: XLSX.WorkBook, sheetName: string): unknown[][] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`The workbook is missing the required "${sheetName}" worksheet.`);
  }
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: false,
  }) as unknown[][];
}

function findHeader(
  rows: unknown[][],
  matches: (header: string) => boolean,
): { rowIndex: number; columnIndex: number } | undefined {
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const columnIndex = rows[rowIndex].findIndex((cell) => matches(normalizeHeader(cell)));
    if (columnIndex >= 0) return { rowIndex, columnIndex };
  }
  return undefined;
}

function findRequiredHeader(
  rows: unknown[][],
  name: string,
  matches: (header: string) => boolean,
): { rowIndex: number; columnIndex: number } {
  const found = findHeader(rows, matches);
  if (!found) throw new Error(`The "${name}" worksheet is missing a "${name}" column.`);
  return found;
}

function toTeamNumber(value: unknown): string {
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) ? text : "";
}

function toDate(value: unknown, allowSerial = false): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getMonth() + 1).padStart(2, "0")}/${String(value.getDate()).padStart(2, "0")}/${value.getFullYear()}`;
  }
  if (allowSerial && typeof value === "number" && value > 1) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed?.y && parsed.m && parsed.d) {
      return `${String(parsed.m).padStart(2, "0")}/${String(parsed.d).padStart(2, "0")}/${parsed.y}`;
    }
  }
  const match = String(value ?? "").match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (!match) return "";
  return `${match[1].padStart(2, "0")}/${match[2].padStart(2, "0")}/${match[3]}`;
}

function toTime(value: unknown): { label: string; minutes: number } | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    const formatted = XLSX.SSF.format("h:mm AM/PM", value % 1);
    return toTime(formatted);
  }
  const text = String(value ?? "").trim();
  const match = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\.?m\.?$/i);
  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 1 || hour > 12 || minute > 59) return undefined;
    const meridiem = match[3].toUpperCase();
    return {
      label: `${hour}:${match[2]} ${meridiem}M`,
      minutes: (hour % 12) * 60 + minute + (meridiem === "P" ? 720 : 0),
    };
  }
  const twentyFourHour = text.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/);
  if (!twentyFourHour) return undefined;
  const hour = Number(twentyFourHour[1]);
  const minute = Number(twentyFourHour[2]);
  const meridiem = hour < 12 ? "AM" : "PM";
  const displayHour = hour % 12 || 12;
  return {
    label: `${displayHour}:${twentyFourHour[2]} ${meridiem}`,
    minutes: hour * 60 + minute,
  };
}

function addFiveMinutes(time: { label: string; minutes: number }): { label: string; minutes: number } {
  const minutes = (time.minutes + 5) % (24 * 60);
  const hour24 = Math.floor(minutes / 60);
  const hour = hour24 % 12 || 12;
  const minute = String(minutes % 60).padStart(2, "0");
  return {
    label: `${hour}:${minute} ${hour24 < 12 ? "AM" : "PM"}`,
    minutes,
  };
}

function toTable(value: unknown): string {
  const match = String(value ?? "").match(/\b(?:table\s*)?(\d+)\b/i);
  return match ? `Table ${match[1]}` : "";
}

function toPanel(value: string): string {
  const panel = value.trim();
  if (!panel) return "";
  return /^panel\b/i.test(panel) ? panel : `Panel ${panel}`;
}

function adjacentValue(rows: unknown[][], row: number, column: number): unknown {
  return rows[row]?.[column + 1] ?? rows[row + 1]?.[column];
}

function findMetadata(workbook: XLSX.WorkBook): EventMetadata {
  const rowsBySheet = ["Team XRef", "Game", "Team Panel Assignments"].map((name) => {
    const sheet = workbook.Sheets[name];
    return sheet
      ? XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          raw: true,
          defval: null,
          blankrows: false,
        }) as unknown[][]
      : [] as unknown[][];
  });
  const gameRows = rowsBySheet[1];
  const firstGameCell = String(gameRows?.[0]?.[0] ?? "");
  const hasGameMetadata = /FIRST LEGO League|FLL.+(?:Tournament|Event)/i.test(firstGameCell);
  let date = hasGameMetadata ? toDate(gameRows?.[2]?.[0]) : "";
  let location = hasGameMetadata ? String(gameRows?.[1]?.[0] ?? "").trim() : "";
  let title = hasGameMetadata ? firstGameCell.trim() : "";
  let eventName = "";

  for (const rows of [rowsBySheet[0], gameRows]) {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
        const value = row[columnIndex];
        const label = normalizeHeader(value);
        if (!date && /(event|tournament)?date/.test(label)) {
          date = toDate(adjacentValue(rows, rowIndex, columnIndex), true);
        }
        if (!location && LOCATION_LABELS.has(label)) {
          location = String(adjacentValue(rows, rowIndex, columnIndex) ?? "").trim();
        }
        if (!eventName && label === "eventname") {
          eventName = String(adjacentValue(rows, rowIndex, columnIndex) ?? "").trim();
        }
        if (!date) date = toDate(value);
        if (!title && typeof value === "string" && /FIRST LEGO League|FLL.+(?:Tournament|Event)/i.test(value)) {
          title = value.trim();
        }
      }
    }
  }

  if (!date) throw new Error('The workbook is missing an event date in its metadata.');
  if (!location) throw new Error('The workbook is missing an event location in its metadata.');
  const eventLabel = eventName || title || location;
  return {
    eventName: eventLabel.toLowerCase().includes(location.toLowerCase())
      ? eventLabel
      : `${eventLabel} - ${location}`,
    date,
  };
}

function readTeamNames(rows: unknown[][]): Map<string, TeamInfo> {
  const numberColumn = findRequiredHeader(rows, "team number", (header) =>
    TEAM_NUMBER_HEADERS.has(header),
  );
  const nameColumn = findHeader(rows, (header) => TEAM_NAME_HEADERS.has(header));
  if (!nameColumn) {
    throw new Error('The "Team Panel Assignments" worksheet is missing a "Team Name" column.');
  }
  const panelColumn = findHeader(rows, (header) => header === "panel" || header === "judgingpanel");

  const teams = new Map<string, TeamInfo>();
  for (const row of rows.slice(Math.max(numberColumn.rowIndex, nameColumn.rowIndex) + 1)) {
    const teamNumber = toTeamNumber(row[numberColumn.columnIndex]);
    const teamName = String(row[nameColumn.columnIndex] ?? "").trim();
    if (teamNumber && teamName) {
      teams.set(teamNumber, {
        name: teamName,
        panel: panelColumn ? String(row[panelColumn.columnIndex] ?? "").trim() : "",
      });
    }
  }
  if (!teams.size) {
    throw new Error('The "Team Panel Assignments" worksheet contains no team numbers and names.');
  }
  return teams;
}

function readMatches(rows: unknown[][], teams: Map<string, TeamInfo>): MatchRow[] {
  const startColumn = findHeader(rows, (header) => header === "start" || header.includes("starttime"));
  const endColumn = findHeader(rows, (header) => header === "end" || header.includes("endtime"));
  if (!startColumn || !endColumn) {
    throw new Error('The "Game" worksheet is missing a "Start" or "End" column.');
  }
  const tableColumns: Array<{ rowIndex: number; columnIndex: number; table: string }> = [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    if (rowIndex > Math.min(startColumn.rowIndex, endColumn.rowIndex)) continue;
    for (let columnIndex = 0; columnIndex < rows[rowIndex].length; columnIndex += 1) {
      const match = String(rows[rowIndex][columnIndex] ?? "").match(/^table\s*(\d+)$/i);
      if (match) {
        tableColumns.push({
          rowIndex,
          columnIndex,
          table: `Table ${match[1]}`,
        });
      }
    }
  }

  if (!tableColumns.length) {
    const teamColumn = findRequiredHeader(rows, "team number", (header) =>
      TEAM_NUMBER_HEADERS.has(header),
    );
    const tableColumn = findRequiredHeader(rows, "table", (header) =>
      header === "table" || header.startsWith("table"),
    );
    const headerRow = Math.max(
      teamColumn.rowIndex,
      startColumn.rowIndex,
      endColumn.rowIndex,
      tableColumn.rowIndex,
    );
    const matches: MatchRow[] = [];
    for (const [offset, row] of rows.slice(headerRow + 1).entries()) {
      const teamNumber = toTeamNumber(row[teamColumn.columnIndex]);
      if (!teamNumber) continue;

      const start = toTime(row[startColumn.columnIndex]);
      const end = toTime(row[endColumn.columnIndex]);
      const location = toTable(row[tableColumn.columnIndex]);
      if (!start || !end || !location) {
        throw new Error(`The Game worksheet has incomplete robot-game values for team ${teamNumber}.`);
      }
      matches.push({
        teamNumber,
        startTime: start.label,
        endTime: end.label,
        location,
        order: headerRow + 1 + offset,
        startMinutes: start.minutes,
      });
    }
    if (!matches.length) {
      throw new Error('The "Game" worksheet contains no complete robot-game assignments.');
    }
    return matches;
  }

  const headerRow = Math.max(startColumn.rowIndex, endColumn.rowIndex);
  const matches: MatchRow[] = [];

  for (const [offset, row] of rows.slice(headerRow + 1).entries()) {
    const start = toTime(row[startColumn.columnIndex]);
    if (!start) continue;
    const assignments = tableColumns.flatMap((tableColumn) => {
      const teamNumber = toTeamNumber(row[tableColumn.columnIndex]);
      return teamNumber ? [{ tableColumn, teamNumber }] : [];
    });
    if (!assignments.length) continue;
    const rawEnd = row[endColumn.columnIndex];
    // The supplied template omits cached End values for some Table 2-only five-minute matches.
    const end = toTime(rawEnd) ?? (rawEnd == null || rawEnd === "" ? addFiveMinutes(start) : undefined);
    if (!end) {
      throw new Error("The Game worksheet has an invalid end time for a robot-game assignment.");
    }

    for (const { tableColumn, teamNumber } of assignments) {
      if (!teams.has(teamNumber)) {
        throw new Error(`Team ${teamNumber} in the Game worksheet has no name in Team Panel Assignments.`);
      }
      matches.push({
        teamNumber,
        startTime: start.label,
        endTime: end.label,
        location: tableColumn.table,
        order: headerRow + 1 + offset,
        startMinutes: start.minutes,
      });
    }
  }
  if (!matches.length) {
    throw new Error('The "Game" worksheet contains no complete robot-game assignments.');
  }
  return matches;
}

function readJudgingSessions(
  workbook: XLSX.WorkBook,
  teams: Map<string, TeamInfo>,
  metadata: EventMetadata,
  sourceFile: string,
): ScheduleRecord[] {
  const records: ScheduleRecord[] = [];
  const seenTeams = new Set<string>();

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    }) as unknown[][];
    const startColumn = findHeader(rows, (header) => header === "start" || header.includes("starttime"));
    const activityColumn = findHeader(rows, (header) => header === "activity");
    if (!startColumn || !activityColumn) continue;

    const endColumn = findHeader(rows, (header) => header === "end" || header.includes("endtime"));
    const teamHeader = findHeader(rows, (header) => header === "team");
    const teamNumber =
      teamHeader &&
      rows[teamHeader.rowIndex]
        .slice(teamHeader.columnIndex + 1)
        .map(toTeamNumber)
        .find(Boolean);
    const resolvedTeamNumber =
      teamNumber ||
      (teams.has(sheetName) ? sheetName : "");
    if (!resolvedTeamNumber) continue;

    const team = teams.get(resolvedTeamNumber);
    const firstDataRow = Math.max(startColumn.rowIndex, activityColumn.rowIndex) + 1;
    for (const row of rows.slice(firstDataRow)) {
      if (!/^judging session\b/i.test(String(row[activityColumn.columnIndex] ?? "").trim())) {
        continue;
      }
      if (seenTeams.has(resolvedTeamNumber)) continue;
      if (!team) {
        throw new Error(
          `Team ${resolvedTeamNumber} in the "${sheetName}" worksheet has no name in Team Panel Assignments.`,
        );
      }

      const start = toTime(row[startColumn.columnIndex]);
      if (!start) continue;
      const end = endColumn ? toTime(row[endColumn.columnIndex]) : undefined;
      records.push({
        eventName: metadata.eventName,
        type: "Judging Session",
        date: metadata.date,
        startTime: start.label,
        endTime: end?.label ?? "",
        location: toPanel(team.panel),
        teamNumber: resolvedTeamNumber,
        teamName: team.name,
        sourceFile,
      });
      seenTeams.add(resolvedTeamNumber);
    }
  }
  return records;
}

function readCeremonies(
  rows: unknown[][],
  metadata: EventMetadata,
  sourceFile: string,
): ScheduleRecord[] {
  const startColumn = findHeader(rows, (header) => header === "start" || header.includes("starttime"));
  const activityColumn = findHeader(rows, (header) => header === "activity");
  if (!startColumn || !activityColumn) return [];

  const endColumn = findHeader(rows, (header) => header === "end" || header.includes("endtime"));
  const records: ScheduleRecord[] = [];
  const addedTypes = new Set<string>();
  const firstDataRow = Math.max(startColumn.rowIndex, activityColumn.rowIndex) + 1;
  for (const row of rows.slice(firstDataRow)) {
    const activity = String(row[activityColumn.columnIndex] ?? "").trim();
    const normalized = activity.replace(/\s+/g, " ").toLowerCase();
    const type =
      normalized === "opening ceremony"
        ? "Opening Ceremony"
        : /^(?:award|awards|closing) ceremony$/.test(normalized)
          ? "Closing Ceremony"
          : "";
    if (!type || addedTypes.has(type)) continue;

    const start = toTime(row[startColumn.columnIndex]);
    if (!start) continue;
    const end = endColumn ? toTime(row[endColumn.columnIndex]) : undefined;
    records.push({
      eventName: metadata.eventName,
      type,
      date: metadata.date,
      startTime: start.label,
      endTime: end?.label ?? "",
      location: "",
      teamNumber: "",
      teamName: "",
      sourceFile,
    });
    addedTypes.add(type);
  }
  return records;
}

export function parseScheduleWorkbook(
  workbook: XLSX.WorkBook,
  sourceFile: string,
): { metadata: EventMetadata; records: ScheduleRecord[] } {
  const gameRows = rowsForSheet(workbook, "Game");
  const teamRows = rowsForSheet(workbook, "Team Panel Assignments");
  rowsForSheet(workbook, "Team XRef");
  const metadata = findMetadata(workbook);
  const teams = readTeamNames(teamRows);
  const matches = readMatches(gameRows, teams);
  const judgingSessions = readJudgingSessions(workbook, teams, metadata, sourceFile);
  const ceremonies = readCeremonies(gameRows, metadata, sourceFile);
  const byTeam = new Map<string, MatchRow[]>();
  for (const match of matches) {
    const teamMatches = byTeam.get(match.teamNumber) ?? [];
    teamMatches.push(match);
    byTeam.set(match.teamNumber, teamMatches);
  }

  for (const [teamNumber, teamMatches] of byTeam) {
    if (!teams.has(teamNumber)) {
      throw new Error(`Team ${teamNumber} in the Game worksheet has no name in Team Panel Assignments.`);
    }
    teamMatches.sort((a, b) => a.startMinutes - b.startMinutes || a.order - b.order);
  }

  const matchTypes = ["Practice Match", "Official Match 1", "Official Match 2", "Official Match 3"];
  const types = new Map<string, string>();
  for (const [teamNumber, teamMatches] of byTeam) {
    teamMatches.forEach((match, index) => {
      types.set(`${teamNumber}:${match.order}`, matchTypes[index] ?? "Robot Game");
    });
  }

  return {
    metadata,
    records: matches.map((match) => ({
      eventName: metadata.eventName,
      type: types.get(`${match.teamNumber}:${match.order}`) ?? "Robot Game",
      date: metadata.date,
      startTime: match.startTime,
      endTime: match.endTime,
      location: match.location,
      teamNumber: match.teamNumber,
      teamName: teams.get(match.teamNumber)?.name ?? "",
      sourceFile,
    })).concat(judgingSessions, ceremonies),
  };
}
