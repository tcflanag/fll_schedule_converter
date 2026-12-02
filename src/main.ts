import { extractFiles } from "./processor";
import { buildCsv, csvFilename } from "./csv";
import { CSV_HEADERS, type FileResult, type ScheduleRecord } from "./types";
import { formatTeamCount, getTeamNameOptions, resolveTeamName, type TeamNameOption } from "./team-names";
import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App root element is missing.");

let records: ScheduleRecord[] = [];
let fileResults: FileResult[] = [];
let customEventName = "";
let teamNameCorrections = new Map<string, string>();
let busy = false;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

function updateTeamNameDisplay(teamNumber: string, value: string, edited: boolean): void {
  document.querySelectorAll<HTMLElement>(".team-name-cell").forEach((cell) => {
    if (cell.dataset.teamNumber === teamNumber) cell.textContent = value;
  });
  document.querySelectorAll<HTMLElement>(".team-editor-row").forEach((row) => {
    if (row.dataset.teamNumber !== teamNumber) return;
    row.classList.toggle("is-edited", edited);
    const indicator = row.querySelector<HTMLElement>(".team-edited-indicator");
    if (indicator) indicator.textContent = edited ? "Edited" : "Source name";
    const resetButton = row.querySelector<HTMLButtonElement>(".team-reset-button");
    if (resetButton) resetButton.disabled = !edited;
  });
  const resetAllButton = document.querySelector<HTMLButtonElement>("#reset-all-team-names");
  if (resetAllButton) resetAllButton.disabled = teamNameCorrections.size === 0;
}

function render(): void {
  const errorCount = fileResults.filter((file) => file.status === "error").length;
  const skippedCount = fileResults.filter((file) => file.status === "skipped").length;
  const teamOptions = getTeamNameOptions(records);
  app!.innerHTML = `
    <main class="shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="ORTOP to FIRST® Event Hub schedule converter home">
          <span class="brand-mark">O</span><span>ORTOP <b>→</b> FIRST® Event Hub</span>
        </a>
        <span class="local-badge"><i></i> Runs locally in your browser</span>
      </header>
      <section class="intro">
        <div class="eyebrow"><span class="eyebrow-rule"></span> SCHEDULE TOOLKIT</div>
        <h1>ORTOP schedules,<br><em>ready for FIRST® Event Hub.</em></h1>
        <p>Convert the ORTOP team schedules shared with competitors into a CSV referees can import into FIRST® Event Hub to find teams quickly.</p>
      </section>
      <section class="upload-card ${busy ? "is-busy" : ""}" id="drop-zone">
        <div class="upload-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/></svg></div>
        <div class="upload-copy">
          <h2>${busy ? "Reading schedules…" : "Drop files to get started"}</h2>
          <p>Upload a ZIP archive or select multiple PDF and XLSX schedules</p>
          <label class="choose-button" for="file-input">${busy ? "Processing…" : "Choose files"}</label>
          <input id="file-input" type="file" accept=".pdf,.xlsx,.zip,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip" multiple ${busy ? "disabled" : ""}>
        </div>
        <span class="file-hint">PDF · XLSX · ZIP</span>
      </section>
      <div class="privacy-note"><span class="lock">⌑</span> Files stay on this device. Nothing is uploaded to a server.</div>
      ${fileResults.length ? renderResults(errorCount, skippedCount, teamOptions) : renderGuide()}
      <footer><span>ORTOP to FIRST® Event Hub</span><span>Private by design <b>·</b> CSV export</span></footer>
    </main>`;

  document.querySelector<HTMLInputElement>("#file-input")?.addEventListener("change", (event) => {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) void processFiles(Array.from(input.files));
  });
  const dropZone = document.querySelector<HTMLElement>("#drop-zone");
  dropZone?.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
  dropZone?.addEventListener("dragleave", () => dropZone.classList.remove("is-dragging"));
  dropZone?.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
    const dropped = Array.from((event as DragEvent).dataTransfer?.files ?? []);
    if (dropped.length) void processFiles(dropped);
  });
  document.querySelector<HTMLButtonElement>("#export-button")?.addEventListener("click", exportCsv);
  document.querySelector<HTMLInputElement>("#event-name-input")?.addEventListener("input", (event) => {
    customEventName = (event.currentTarget as HTMLInputElement).value;
    const displayedEventName = customEventName.trim();
    document.querySelectorAll<HTMLElement>(".event-name-cell").forEach((cell, index) => {
      cell.textContent = displayedEventName || records[index].eventName;
    });
  });
  document.querySelectorAll<HTMLInputElement>(".team-name-input").forEach((input) => {
    input.addEventListener("input", () => {
      const teamNumber = input.dataset.teamNumber;
      if (teamNumber === undefined) return;
      const sourceName = teamOptions.find((team) => team.teamNumber === teamNumber)?.sourceName ?? "";
      if (input.value === sourceName) teamNameCorrections.delete(teamNumber);
      else teamNameCorrections.set(teamNumber, input.value);
      updateTeamNameDisplay(teamNumber, input.value, teamNameCorrections.has(teamNumber));
    });
  });
  document.querySelectorAll<HTMLButtonElement>(".team-reset-button").forEach((button) => {
    button.addEventListener("click", () => {
      const teamNumber = button.dataset.teamNumber;
      if (teamNumber === undefined) return;
      teamNameCorrections.delete(teamNumber);
      render();
    });
  });
  document.querySelector<HTMLButtonElement>("#reset-all-team-names")?.addEventListener("click", () => {
    teamNameCorrections.clear();
    render();
  });
}

function renderGuide(): string {
  return `
    <section class="guide">
      <div class="guide-heading"><span class="section-label">HOW IT WORKS</span><span class="guide-line"></span></div>
      <div class="steps">
        <article class="step"><span class="step-number">01</span><div><h3>Add schedules</h3><p>Choose a ZIP containing PDFs or XLSX workbooks, or select individual files together.</p></div></article>
        <article class="step"><span class="step-number">02</span><div><h3>Check the results</h3><p>Review extracted team games and see which files need attention.</p></div></article>
        <article class="step"><span class="step-number">03</span><div><h3>Import into Event Hub</h3><p>Download the CSV and import it into FIRST® Event Hub so referees can find teams quickly.</p></div></article>
      </div>
      <div class="format-note"><span class="format-icon">↳</span><span>PDF schedule rows and XLSX robot-game and judging rows <i>·</i> Exact CSV column order</span></div>
    </section>`;
}

function renderResults(errors: number, skipped: number, teams: TeamNameOption[]): string {
  const fileRows = fileResults
    .map(
      (file) => `<div class="file-row">
        <span class="file-type ${file.status}">${file.status === "parsed" ? "✓" : file.status === "error" ? "!" : "–"}</span>
        <span class="file-name">${escapeHtml(file.fileName)}</span>
        <span class="file-detail">${escapeHtml(file.details)}</span>
        <span class="file-count">${file.records ? `${file.records} rows` : ""}</span>
      </div>`,
    )
    .join("");
  const tableRows = records
    .map(
      (record) => `<tr>
        <td class="event-name-cell">${escapeHtml(customEventName.trim() || record.eventName)}</td><td><span class="type-pill">${escapeHtml(record.type)}</span></td>
        <td>${escapeHtml(record.date)}</td><td>${escapeHtml(record.startTime)}</td><td>${escapeHtml(record.endTime)}</td>
        <td>${escapeHtml(record.location)}</td><td class="team-number">${escapeHtml(record.teamNumber)}</td><td class="team-name-cell" data-team-number="${escapeHtml(record.teamNumber)}">${escapeHtml(resolveTeamName(record, teamNameCorrections))}</td>
      </tr>`,
    )
    .join("");

  return `
    <section class="results">
      <div class="results-head"><div><span class="section-label">EXTRACTION RESULTS</span><h2>Review your schedules</h2></div>
        <button id="export-button" class="export-button" ${records.length ? "" : "disabled"}><span>↓</span> Export CSV</button></div>
      <div class="stats">
        <div class="stat"><strong>${records.length}</strong><span>schedule rows</span></div>
        <div class="stat"><strong>${formatTeamCount(teams)}</strong><span>teams found</span></div>
        <div class="stat ${errors ? "has-warning" : ""}"><strong>${errors}</strong><span>files need review</span></div>
        <div class="stat"><strong>${skipped}</strong><span>unsupported files skipped</span></div>
      </div>
      <div class="event-name-control">
        <label for="event-name-input">Event name for CSV</label>
        <input id="event-name-input" type="text" value="${escapeHtml(customEventName)}" placeholder="Enter an event name">
        <span>Applied to every exported row</span>
      </div>
      <details class="import-help">
        <summary>How to import this schedule into FIRST® Event Hub</summary>
        <div class="import-help-content">
          <p class="import-help-prerequisite">
            <strong>Before you begin:</strong> You must be an <em>Event Admin</em> for this event.
            Without that role, Event Hub does not show the schedule controls. If you cannot see
            <em>Schedule</em> or <em>Custom Schedule</em>, verify your role or ask an event
            administrator to grant you Event Admin access.
          </p>
          <ol>
            <li>
              <strong>Open the import screen.</strong>
              In Event Hub, open the correct event, set <em>View as Admin</em>, then go to
              <em>Schedule</em> → <em>Custom Schedule</em> → <em>Import Schedule</em>.
              Note the exact event name shown at the top of the import screen. Event Hub names
              are sometimes abbreviated compared with ORTOP schedules or other documents.
            </li>
            <li>
              <strong>Match the event name.</strong>
              If Event Hub reports an invalid event name, copy its exact header text into
              <em>Event name for CSV</em>, export the CSV again, then use <em>Change File</em>
              in Event Hub to select the new CSV.
              <span class="import-help-warning">Renaming the downloaded file does not change the event name stored inside the CSV.</span>
            </li>
            <li>
              <strong>Correct team names if needed.</strong>
              If validation shows <em>invalid team name</em>, find that team by its number in the
              editor below and correct the spelling to match Event Hub exactly. The correction
              applies to every row for that team, including practice, official matches, and judging.
              Download the corrected CSV with <em>Export CSV</em>, then use <em>Change File</em> in
              Event Hub to select it.
            </li>
            <li>
              <strong>Finish the import.</strong>
              Do not proceed while red validation errors remain. Once they are clear, click
              <em>Import</em>, inspect the preview, click <em>Set Schedule</em>, and confirm the
              success message and schedule.
            </li>
          </ol>
        </div>
      </details>
      <section class="team-name-editor" aria-labelledby="team-editor-heading">
        <div class="team-editor-heading">
          <div><span class="section-label">TEAM NAME CORRECTIONS</span><h3 id="team-editor-heading">Match names to Event Hub</h3></div>
          <button id="reset-all-team-names" class="team-reset-all" ${teamNameCorrections.size ? "" : "disabled"}>Reset all</button>
        </div>
        <p class="team-editor-note">Edit any team by number. Changes apply to every schedule row and are only kept for this loaded schedule.</p>
        <div class="team-editor-list">${teams.map((team) => {
          const edited = teamNameCorrections.has(team.teamNumber);
          const correction = teamNameCorrections.get(team.teamNumber);
          const teamName = correction === undefined ? team.sourceName : correction;
          return `<div class="team-editor-row ${edited ? "is-edited" : ""}" data-team-number="${escapeHtml(team.teamNumber)}">
            <label class="team-editor-number" for="team-name-${escapeHtml(team.teamNumber)}">Team ${escapeHtml(team.teamNumber)}</label>
            <input id="team-name-${escapeHtml(team.teamNumber)}" class="team-name-input" data-team-number="${escapeHtml(team.teamNumber)}" type="text" value="${escapeHtml(teamName)}" aria-label="Team ${escapeHtml(team.teamNumber)} name">
            <span class="team-edited-indicator">${edited ? "Edited" : "Source name"}</span>
            <button class="team-reset-button" data-team-number="${escapeHtml(team.teamNumber)}" aria-label="Reset team ${escapeHtml(team.teamNumber)} name" ${edited ? "" : "disabled"}>Reset</button>
          </div>`;
        }).join("")}</div>
      </section>
      <div class="table-wrap"><table><thead><tr>${CSV_HEADERS.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
      <tbody>${tableRows || `<tr><td class="empty-state" colspan="8">No schedule records could be extracted.</td></tr>`}</tbody></table></div>
      <p class="match-note">PDF match labels follow the listed schedule order; XLSX match labels follow each team's start-time order.</p>
      <div class="file-report"><div class="file-report-heading"><h3>Files processed</h3><span>${fileResults.length} total</span></div>${fileRows}</div>
    </section>`;
}

async function processFiles(files: File[]): Promise<void> {
  busy = true;
  render();
  try {
    const result = await extractFiles(files);
    records = result.records;
    fileResults = result.files;
    customEventName = records[0]?.eventName ?? "";
    teamNameCorrections = new Map();
  } catch (error) {
    records = [];
    customEventName = "";
    teamNameCorrections = new Map();
    fileResults = [{
      fileName: "Upload",
      status: "error",
      details: error instanceof Error ? error.message : "Files could not be processed.",
      records: 0,
    }];
  } finally {
    busy = false;
    render();
  }
}

function exportCsv(): void {
  if (!records.length) return;
  const eventName = customEventName.trim() || records[0].eventName;
  const content = buildCsv(records, eventName, teamNameCorrections);
  const url = URL.createObjectURL(new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = csvFilename(eventName);
  link.click();
  URL.revokeObjectURL(url);
}

render();
