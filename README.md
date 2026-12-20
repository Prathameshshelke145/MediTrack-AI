# MediTrack AI

MediTrack AI is a prototype for uploading medical reports, reviewing page-by-page text, and requesting cited AI explanations. It is not a diagnostic or treatment tool. See the [architecture and API specification](./MediTrack_AI_Architecture_and_API_Spec.md) for the broader roadmap.

## Architecture

| Layer | What it does today |
| --- | --- |
| [Vanilla JavaScript frontend](./frontend/) | Fetches sample reports, requests explanations, and checks `/health`. The Vite dev server forwards these requests to Express on the same browser origin. |
| [Express API](./backend/src/app.js) | Responds with JSON, sets security headers, and returns a consistent error format without exposing internal exceptions. |
| [Mongoose connection](./backend/src/config/db.js) | Connects to MongoDB Atlas or a local MongoDB server. The health route sends a database ping before reporting that the service is ready. |

The backend [entry point](./backend/src/server.js) reads configuration and connects to MongoDB before starting Express. An ES module is a JavaScript file that shares code using `export` and `import`; separating the Express app from startup lets tests exercise HTTP routes without needing a running database.

The document library uses MongoDB-backed sessions and stores PDFs, extracted text, and explanations with owner-scoped GridFS metadata. Sign-in accepts a seeded username; passwords are hashed with Argon2id. Each lookup checks the signed-in account. PDF.js extracts text locally from the actual uploaded file, with page numbers.

### Gemini integration

- **Uploaded reports:** Upload a PDF from **Documents**, then open it under **Report Insights**. Review the extracted pages and choose **Send to Gemini and analyze**. Only that action sends the selected report's extracted text to [Gemini 3.1 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite). The server checks each cited quote and the reported fields before saving the summary and reading cards. Older summaries remain visible; run analysis again to add comparable readings.
- **Compare reports:** Select two or more uploaded reports under **Report Insights** and choose **Compare reports** for a card view. Use **Print / save PDF** for a clinician-facing table. The comparison groups readings by printed test name and unit, preserves source and page references, and does not convert units or call Gemini.
- **Delete uploads:** Use **Delete** next to a file in **Documents**. After confirmation, the app removes the PDF and its saved local insights. An interrupted deletion can be retried from the document list.
- **Summarize documents:** Use **Summarize documents** on the Documents page to see key findings across the entire account library, with reported flags first and cited values grouped by PDF. It combines verified saved findings with readings extracted locally, without a new Gemini request. Flags come from the report, not inferred ranges. Page links download the source PDFs.
- **Configuration:** Set `GOOGLE_API_KEY` and optionally override `GOOGLE_MODEL` in the backend's private `.env`. Keep the key out of frontend code. `EMBEDDING_MODEL` remains reserved for report chat.

## Run locally

1. Install a supported Node.js LTS release (Node 24 recommended), then run `npm ci` from the project root.
2. If `backend/.env` is missing, copy [backend/.env.example](./backend/.env.example) there. For Atlas, set `MONGODB_URI` to your cluster connection string, ensure the Atlas database user has access, and allow your development IP in Atlas. For local MongoDB, start it and keep the example URI. Never commit your real `.env`.
3. Ensure `SESSION_SECRET` is a random value of at least 32 characters. Run `npm run seed:demo` once to provision the local demo accounts. The seed script refuses to run against production or a remote database.
4. From the project root, run `npm run dev:api` and `npm run dev:web` in separate terminals.
5. Open <http://localhost:5173>. The footer shows **Local services connected**. Sign in, upload a synthetic PDF, review its extracted text, and request an AI explanation.

`PORT` defaults to 5000. The Vite proxy reads the same backend port from its environment or `backend/.env`. If you change the port, restart both processes. The production build generates static frontend files; serve them behind the same HTTPS origin that routes `/health` and `/api/v1` to Express.

## Demo accounts and PDFs

| Username | Password |
| --- | --- |
| `demo-asha` | `Asha-Demo-2026!` |
| `demo-rohan` | `Rohan-Demo-2026!` |

Use these accounts and the [synthetic PDFs](./doc/) for local testing only. Upload a file as the first account, sign out, and sign in as the second to see a separate library. The upload limit defaults to 15 MB. Analysis supports text-based PDFs up to 20 pages and 40,000 extracted characters. Scanned documents need OCR, and password-protected files must be unlocked. This prototype has no malware scanning; do not use real patient records.

## Verify

- `npm test` checks health, configuration, the error envelope, and the demo's report and citation validation. It does not make Gemini calls or require an Atlas account.
- `npm run build` builds the frontend.
- Set `MEDITRACK_TEST_MONGODB_URI` to a local MongoDB URI before running `npm test` to exercise real sessions, GridFS, and account isolation. The test uses a fresh, randomly named database and removes it afterward.
- With both services running, request <http://localhost:5000/health> directly and <http://localhost:5173/health> through Vite. Both should return `200` with `data.database: "connected"`. If MongoDB goes down after Express starts, the route returns `503 DATABASE_UNAVAILABLE`.

