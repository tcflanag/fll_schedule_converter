# ORTOP to FIRST® Event Hub Schedule Converter

A browser-based tool for converting ORTOP team schedule PDFs and XLSX workbooks into CSV schedules that referees can import into the official FIRST® Event Hub platform. Files are processed locally in your browser and are not uploaded.

XLSX workbooks must contain `Game` and `Team Panel Assignments` worksheets, with team numbers, start/end times, and table assignments on `Game`, team numbers and names on `Team Panel Assignments`, and event date/location metadata in the workbook. Judging sessions are read from team schedule worksheets, using each team's panel assignment as the room/location. Opening Ceremony and Award Ceremony rows are included when their times are present in `Game`; Award Ceremony is exported as Closing Ceremony. Cached spreadsheet values are read as-is; formulas are not recalculated. PDF exports continue to include only rows extracted from the PDF.

## Run locally

```sh
npm ci
npm run dev
```

Run the test suite with `npm test` and create a production build with `npm run build`.

## Deployment

The `Deploy to GitHub Pages` workflow runs on pushes to `main` and can also be started manually. It tests and builds the app, then deploys it to [GitHub Pages](https://tcflanag.github.io/fll_schedule_converter/).
