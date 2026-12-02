import type { ScheduleRecord } from "./types";

export type TeamNameCorrectionMap = ReadonlyMap<string, string>;

export type TeamNameOption = {
  teamNumber: string;
  sourceName: string;
};

export function formatTeamCount(teams: readonly TeamNameOption[]): string {
  return String(teams.length);
}

export function getTeamNameOptions(records: ScheduleRecord[]): TeamNameOption[] {
  const teams = new Map<string, string>();
  for (const record of records) {
    if (!teams.has(record.teamNumber)) teams.set(record.teamNumber, record.teamName);
  }
  return Array.from(teams, ([teamNumber, sourceName]) => ({ teamNumber, sourceName }));
}

export function resolveTeamName(
  record: ScheduleRecord,
  corrections: TeamNameCorrectionMap,
): string {
  return corrections.has(record.teamNumber)
    ? corrections.get(record.teamNumber) ?? ""
    : record.teamName;
}

export function resolveTeamNames(
  records: ScheduleRecord[],
  corrections: TeamNameCorrectionMap,
): ScheduleRecord[] {
  return records.map((record) => ({
    ...record,
    teamName: resolveTeamName(record, corrections),
  }));
}
