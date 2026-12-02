import JSZip from "jszip";
import * as pdfjs from "pdfjs-dist";
import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractFiles } from "./processor";

const getDocumentMock = vi.hoisted(() => vi.fn());
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: getDocumentMock,
}));

const pdfText = `FIRST LEGO League Qualifying Tournament
Hillsboro
12/6/2024

Team 33916 LatinoXmetaforce
9:30 AM 9:37 AM Robot Game - Table 2
10:15 AM 10:22 AM Robot Game - Table 1
12:00 PM 12:07 PM Robot Game - Table 1
1:45 PM 1:52 PM Robot Game - Table 2`;

function asFile(name: string, content: Blob): File {
  Object.defineProperty(content, "name", { value: name });
  return content as File;
}

function mockPdfDocument(): void {
  const lines = pdfText.split("\n");
  getDocumentMock.mockReturnValue({
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => ({
          items: lines.map((str, index) => ({
            str,
            transform: [1, 0, 0, 1, 0, (lines.length - index) * 10],
          })),
        }),
      }),
    }),
  });
}

function scheduleWorkbookBytes(): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["Team Number", "Start Time", "End Time", "Table"],
      [26706, "9:30 AM", "9:35 AM", 1],
    ]),
    "Game",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Team Number", "Team Name"], [26706, "Fossilized"]]),
    "Team Panel Assignments",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Location", "Roseburg"], ["Event Date", "12/5/2026"]]),
    "Team XRef",
  );
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

describe("extractFiles PDF and ZIP compatibility", () => {
  beforeEach(() => {
    vi.mocked(pdfjs.getDocument).mockReset();
    mockPdfDocument();
  });

  it("continues extracting standalone PDFs and PDFs inside ZIP archives", async () => {
    const archive = new JSZip();
    archive.file("inside/team.pdf", "mock PDF");
    const zip = await archive.generateAsync({ type: "blob" });
    const result = await extractFiles([
      asFile("standalone.pdf", new Blob(["mock PDF"])),
      asFile("schedules.zip", zip),
    ]);

    expect(result.files.map(({ fileName, status }) => [fileName, status])).toEqual([
      ["standalone.pdf", "parsed"],
      ["inside/team.pdf", "parsed"],
    ]);
    expect(result.records).toHaveLength(8);
  });

  it("reports ZIP archives without supported schedule files", async () => {
    const archive = new JSZip();
    archive.file("readme.txt", "No schedules");
    const zip = await archive.generateAsync({ type: "blob" });
    const result = await extractFiles([asFile("empty.zip", zip)]);

    expect(result.files[0]).toMatchObject({
      status: "error",
      details: "The ZIP archive contains no PDF or XLSX schedule files.",
    });
  });

  it("extracts a standalone XLSX workbook", async () => {
    const result = await extractFiles([
      asFile("roseburg.xlsx", new Blob([scheduleWorkbookBytes()])),
    ]);

    expect(result.files[0]).toMatchObject({ status: "parsed", records: 1 });
    expect(result.records[0]).toMatchObject({
      date: "12/05/2026",
      startTime: "9:30 AM",
      endTime: "9:35 AM",
      location: "Table 1",
      teamNumber: "26706",
      teamName: "Fossilized",
    });
  });

  it("extracts XLSX schedules inside ZIP archives", async () => {
    const archive = new JSZip();
    archive.file("inside/schedule.xlsx", scheduleWorkbookBytes());
    const zip = await archive.generateAsync({ type: "blob" });
    const result = await extractFiles([asFile("schedules.zip", zip)]);

    expect(result.files).toMatchObject([
      { fileName: "inside/schedule.xlsx", status: "parsed", records: 1 },
    ]);
    expect(result.records[0].teamName).toBe("Fossilized");
  });
});
