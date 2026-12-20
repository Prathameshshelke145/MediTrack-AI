# MediTrack AI

Private PDF report storage and source-cited reading support for reviewing synthetic medical reports. MediTrack AI lets a signed-in user upload PDF reports, inspect page-level text extraction, request an optional plain-language explanation from Google Gemini, compare verified readings across reports, and summarize evidence from the account's report library.

[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-GridFS-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/docs/manual/core/gridfs/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

> **Important:** This is a prototype and an information tool, not a diagnostic or treatment system. Use the included synthetic PDFs for local testing. Do not upload real patient records.

## Project Overview

### Problem

Medical reports are often difficult to review outside a clinical workflow. Values may be spread across several PDFs, the source page can be hard to find again, and a user may want a concise explanation without losing the original wording or reported flags.

### Solution

MediTrack AI provides a private, account-scoped document workspace. It stores uploaded PDFs in MongoDB GridFS, extracts selectable text page by page with PDF.js, and keeps source-page references with saved findings. The optional Gemini step is explicit: the user chooses **Send to Gemini and analyze** after local extraction. Returned citations and readings are checked against the extracted page text before they are saved.

### Purpose and users

The project is intended for a portfolio-quality prototype and local engineering evaluation. It is useful for:

- reviewing synthetic laboratory PDFs in a browser;
- demonstrating authenticated document ownership and file streaming;
- inspecting extracted source text before requesting an explanation;
- comparing matching tests across uploaded reports without unit conversion; and
- showing how grounded AI output can be constrained and verified before display.

## Key Features

- **Session sign-in:** Username/password sign-in with MongoDB-backed Express sessions and an HttpOnly cookie.
- **Private PDF library:** Upload, list, download, and delete one PDF at a time. Each file is scoped to the signed-in account.
- **PDF validation:** Checks the `.pdf` extension, MIME type, PDF header, and `%%EOF` trailer before storing the file.
- **Page-level extraction:** Runs PDF.js in a worker thread and retains page numbers for selectable text.
- **Explicit Gemini consent:** AI analysis is only requested when the user chooses the analysis action; a saved analysis can be viewed without a new request.
- **Citation verification:** Findings must cite a page and a contiguous quote present in that page's extracted text. Structured readings are kept only when the cited text also contains the reported test fields.
- **Report comparison:** Groups readings by printed test name and unit; it does not convert units or infer missing flags.
- **Document-library summaries:** Reuses verified saved findings and locally extracted rows across the account's documents, with links back to source PDFs.
- **Safe error responses:** Uses a consistent `{ success, error }` envelope for failures and avoids returning internal exception details.
- **Operational health check:** `/health` reports API and MongoDB readiness with a safe `503` response when the database is unavailable.

## System Architecture

The application is a two-package JavaScript workspace. Vite serves the browser UI during development and proxies `/health` and `/api/` to Express. The production API connects to MongoDB, creates an authenticated document workspace, and calls Gemini only from the server when analysis is requested.

```mermaid
flowchart LR
    Browser[Browser UI<br/>Vanilla HTML CSS JS]
    Vite[Vite dev server]
    API[Node.js Express API]
    Auth[Session authentication]
    Docs[Document routes and summaries]
    PDF[PDF.js worker]
    Mongo[(MongoDB)]
    GridFS[(reports GridFS)]
    Users[(users collection)]
    Sessions[(sessions collection)]
    Gemini[Google Gemini API]

    Browser --> Vite
    Vite -->|/health and /api proxy| API
    API --> Auth
    API --> Docs
    Auth --> Users
    Auth --> Sessions
    Docs --> GridFS
    Docs --> PDF
    Docs -->|optional server-side request| Gemini
    Mongo --- GridFS
    Mongo --- Users
    Mongo --- Sessions
```

### Component responsibilities

| Component | Responsibility |
| --- | --- |
| `frontend/index.html` and `frontend/js/` | Browser UI, fetch wrapper, sign-in state, upload/delete actions, extraction display, comparisons, and summaries. |
| `frontend/vite.config.js` | Proxies `/health` and `/api/` to the backend port during development. |
| `backend/src/app.js` | Creates the Express app, mounts the health route and workspace routers, applies Helmet, and normalizes errors. |
| `backend/src/workspace/` | Auth/session behavior, GridFS document routes, PDF extraction orchestration, Gemini analysis, and library summaries. |
| MongoDB | Stores users and sessions, and stores original PDFs plus metadata, extracted text, and saved analysis under the `reports` GridFS bucket. |
| Google Gemini | Optional server-side provider for the explicit report-analysis action. The API key is not sent to the browser. |

## Application Workflow

1. The browser loads the Vite-served page and checks `/health` through the Vite proxy.
2. The user signs in with a seeded local demo account. Express validates the input, verifies the Argon2 password hash, regenerates the session, and stores the session in MongoDB.
3. The browser requests the account's document list. The backend applies `metadata.ownerId` to every document query.
4. The user uploads a PDF. Multer limits the request, the backend validates the file signature, and GridFS stores the PDF with the owner ID in metadata.
5. When a report is opened, the backend extracts selectable text in a worker thread. The browser displays the extracted pages and any saved analysis.
6. If the user chooses AI analysis, the backend sends extracted page text to Gemini with a JSON schema and grounding instructions. The backend verifies the returned quotes and readings against the source text, saves the result, and returns it to the browser.
7. The user can select analyzed reports for comparison or summarize the full account library. Both views retain page links and avoid inventing flags or converting units.

```mermaid
sequenceDiagram
    actor User
    participant Browser
    participant API as Express API
    participant Mongo as MongoDB
    participant PDF as PDF.js worker
    participant Gemini as Google Gemini

    User->>Browser: Sign in
    Browser->>API: POST /api/v1/auth/login
    API->>Mongo: Verify user and save session
    Mongo-->>API: User session
    API-->>Browser: User and session cookie
    User->>Browser: Upload PDF
    Browser->>API: POST /api/v1/documents
    API->>Mongo: Store PDF in reports GridFS
    API-->>Browser: Document metadata
    User->>Browser: Open report
    Browser->>API: POST /api/v1/documents/:id/extract
    API->>PDF: Extract page text
    PDF-->>API: Pages or extraction error
    API->>Mongo: Cache extraction metadata
    API-->>Browser: Pages and saved analysis
    User->>Browser: Send to Gemini and analyze
    Browser->>API: POST /api/v1/documents/:id/analysis
    API->>Gemini: Request schema-constrained explanation
    Gemini-->>API: Findings, readings, citations
    API->>API: Verify page quotes and reading fields
    API->>Mongo: Save verified analysis
    API-->>Browser: Analysis and readings
```

## Technology Stack

| Area | Technology used in the current implementation |
| --- | --- |
| Runtime | Node.js `>=22.13.0` |
| Frontend | Vanilla HTML, CSS, and JavaScript ES modules |
| Frontend tooling | Vite `8.4.4`; Instrument Sans and Schibsted Grotesk font packages |
| Backend | Express `5.3.0` |
| Database | MongoDB accessed through the MongoDB driver exposed by Mongoose `9.13.6` |
| File storage | MongoDB GridFS bucket `reports` (`reports.files` and `reports.chunks`) |
| Authentication | `express-session` with `connect-mongo`; Argon2 password hashing |
| Uploads | Multer with in-memory buffering and size/part limits |
| PDF processing | `pdfjs-dist` in a Node worker thread |
| AI integration | Direct server-side Google Generative Language API request; default model is `gemini-3.1-flash-lite` |
| Validation | Zod schemas for login and Gemini response payloads |
| Security middleware | Helmet, request rate limits, same-origin request header, HttpOnly/SameSite cookies, owner-scoped queries |
| Tests | Node's built-in `node:test` runner and `node:assert`; one frontend comparison test |

The repository does not currently use LangChain, Mongoose model files, vector embeddings, OCR, or a separate AI service. Those are discussed as future or planned directions in the architecture specification, not as current capabilities.

## Repository Structure

```text
.
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── scripts/
│   │   └── seed-demo-users.js
│   ├── src/
│   │   ├── ai/gemini.js              # Gemini request and JSON parsing
│   │   ├── app.js                    # Express app, health, routers, errors
│   │   ├── config/                   # MongoDB connection and env validation
│   │   ├── demo/                     # Synthetic report fixtures and demo helpers
│   │   ├── http.js                   # Error response envelope
│   │   └── workspace/                # Auth, documents, PDF, analysis, summaries
│   └── test/                         # Backend unit and integration-style tests
├── frontend/
│   ├── index.html                    # Browser shell and accessible UI markup
│   ├── css/styles.css                # Application styles
│   ├── js/                           # API, workspace, analysis, summary, comparison modules
│   ├── package.json
│   └── vite.config.js                # Development proxy configuration
├── doc/
│   ├── MediTrack_AI_Architecture_and_API_Spec.md
│   ├── sample-blood-count.pdf
│   ├── sample-lipid-panel.pdf
│   └── sample-thyroid-panel.pdf
├── package.json                     # Workspace scripts and Node engine
└── .gitignore
```

Generated `node_modules/` and `dist/` directories are intentionally excluded from this tree.

## Getting Started

### Prerequisites

- Node.js `22.13.0` or newer, matching the root `engines` field.
- npm.
- A running MongoDB instance or a MongoDB Atlas connection string.
- Optional: a Google Gemini API key for AI analysis. Local upload and PDF extraction do not require Gemini.

### Install and configure

```bash
git clone <your-repository-url>
cd MediTrack-AI
npm ci
copy backend\.env.example backend\.env
```

On macOS/Linux, use `cp backend/.env.example backend/.env` instead of `copy`.

Edit `backend/.env` and set a random `SESSION_SECRET` of at least 32 characters. For a local MongoDB server, the example `MONGODB_URI` points to `mongodb://127.0.0.1:27017/meditrack`. For Atlas, replace it with a `mongodb+srv://...` connection string and configure network access in Atlas.

Seed the local demo accounts after MongoDB is running:

```bash
npm run seed:demo
```

The seed command intentionally refuses to run against production or a non-local database.

### Start the application

Run each command in a separate terminal:

```bash
npm run dev:api
npm run dev:web
```

Open [http://localhost:5173](http://localhost:5173). The backend health endpoint is available at [http://localhost:5000/health](http://localhost:5000/health) when `PORT=5000`.

The development Vite server reads `PORT` from the backend environment and proxies `/health` and `/api/` to `127.0.0.1:<PORT>`.

### Demo accounts and sample reports

The seed script creates these local-only accounts:

| Username | Password |
| --- | --- |
| `demo-asha` | `Asha-Demo-2026!` |
| `demo-rohan` | `Rohan-Demo-2026!` |

The three synthetic PDFs in [`doc/`](./doc/) can be uploaded through the UI. These credentials and files are for local demonstration only.

## Environment Variables

| Variable | Required | Purpose | Safe example |
| --- | --- | --- | --- |
| `NODE_ENV` | No | Controls whether the session cookie uses the `secure` flag and whether the API binds to localhost in development. | `development` |
| `PORT` | No | Backend HTTP port. Defaults to `5000`; must be an integer from 1 to 65535. | `5000` |
| `MONGODB_URI` | Yes | MongoDB connection string. The server exits if it is absent or does not start with `mongodb://` or `mongodb+srv://`. | `mongodb://127.0.0.1:27017/meditrack` |
| `SESSION_SECRET` | Yes | Session signing secret. The server requires a random value with at least 32 characters. | `replace-with-a-long-random-secret` |
| `GOOGLE_API_KEY` | Optional | Server-side key used for the explicit Gemini analysis action. Leave blank to run without AI analysis. | *(blank for local extraction only)* |
| `GOOGLE_MODEL` | Optional | Gemini model name. Used with `GOOGLE_API_KEY`; the example defaults to `gemini-3.1-flash-lite`. | `gemini-3.1-flash-lite` |
| `MAX_UPLOAD_MB` | No | Maximum upload size. Defaults to `15`; accepted values are whole numbers from 1 to 25. | `15` |

`FRONTEND_ORIGIN`, `LLM_PROVIDER`, and `EMBEDDING_MODEL` appear in the example environment file but are not currently read by the server implementation. They are not required for the current application.

## API Documentation

All JSON responses use the following shapes:

```json
{ "success": true, "data": { "...": "..." } }
```

```json
{ "success": false, "error": { "code": "NOT_FOUND", "message": "Route not found." } }
```

Mutation requests from the browser must include `X-MediTrack-Request: 1`. Document routes also require a valid session. The API returns `401` for an unauthenticated document request, `403` when the same-origin header is missing, and `404` when a document is not owned by the signed-in user or does not exist.

### Implemented endpoints

| Method | Path | Description | Authentication |
| --- | --- | --- | --- |
| `GET` | `/health` | Returns API/database readiness. | None |
| `POST` | `/api/v1/auth/login` | Validates JSON credentials and creates a session. | Same-origin header; rate limited |
| `GET` | `/api/v1/auth/me` | Returns the current signed-in user. | Signed-in session |
| `POST` | `/api/v1/auth/logout` | Destroys the current session and clears the cookie. | Same-origin header |
| `GET` | `/api/v1/documents` | Lists up to the latest 50 owned PDFs. Add `?view=insights` to include saved readings. | Signed-in session |
| `POST` | `/api/v1/documents` | Uploads one validated PDF as multipart field `file`. | Signed-in session and same-origin header |
| `GET` | `/api/v1/documents/:documentId/file` | Streams the owned PDF for download. | Signed-in session |
| `DELETE` | `/api/v1/documents/:documentId` | Deletes the owned GridFS file and its chunks. | Signed-in session and same-origin header |
| `POST` | `/api/v1/documents/summary` | Summarizes evidence from the signed-in user's report library. | Signed-in session and same-origin header |
| `POST` | `/api/v1/documents/:documentId/extract` | Extracts and caches page-level PDF text. | Signed-in session and same-origin header |
| `POST` | `/api/v1/documents/:documentId/analysis` | Returns saved analysis or sends extracted text to Gemini when `{ "sendToGemini": true }`. | Signed-in session, same-origin header, JSON body |

Example login request:

```http
POST /api/v1/auth/login
Content-Type: application/json
X-MediTrack-Request: 1

{"username":"demo-asha","password":"Asha-Demo-2026!"}
```

Example upload request:

```bash
curl -b cookies.txt -c cookies.txt \
  -H "X-MediTrack-Request: 1" \
  -F "file=@doc/sample-blood-count.pdf" \
  http://localhost:5000/api/v1/documents
```

The detailed design brief, including proposed future API contracts, is available in [`doc/MediTrack_AI_Architecture_and_API_Spec.md`](./doc/MediTrack_AI_Architecture_and_API_Spec.md). Its planned endpoints should not be interpreted as currently mounted routes.

## Database Design

The current implementation uses MongoDB collections directly rather than a Mongoose model/schema directory.

- **`users`** stores demo user accounts, Argon2 password hashes, usernames, optional email lookup, display name, and creation time.
- **`sessions`** is managed by `connect-mongo` and stores Express session state.
- **`reports.files`** is the GridFS file metadata collection. Each file has a filename, size, upload date, and `metadata.ownerId`. Extraction and analysis are stored under `metadata.extraction` and `metadata.analysis` on the same file record.
- **`reports.chunks`** stores the binary GridFS chunks for the original PDF. Delete operations remove chunks and the corresponding file metadata.

Every document query is filtered by the authenticated user's MongoDB `ObjectId`. The API also marks a file as `metadata.deleting` before removing chunks so an interrupted delete can be retried safely.

```mermaid
erDiagram
    USER ||--o{ REPORT_FILE : owns
    REPORT_FILE ||--o{ REPORT_CHUNK : stores
    USER ||--o{ SESSION : has

    USER {
        ObjectId _id PK
        string username UK
        string email
        string passwordHash
        string fullName
        date createdAt
    }
    REPORT_FILE {
        ObjectId _id PK
        ObjectId ownerId FK
        string filename
        int length
        date uploadDate
        object extraction
        object analysis
        boolean deleting
    }
    REPORT_CHUNK {
        ObjectId _id PK
        ObjectId files_id FK
        int n
        binary data
    }
    SESSION {
        string _id PK
        object session
        date expires
    }
```

## Security and Error Handling

- Passwords are verified with Argon2 and are never stored as plaintext.
- Sessions are stored in MongoDB and use the `meditrack.sid` cookie with `HttpOnly`, `SameSite=Lax`, an eight-hour lifetime, and `Secure` enabled outside local development.
- All document routes require a signed-in session and filter by `metadata.ownerId`.
- Mutating browser requests require `X-MediTrack-Request: 1`.
- Helmet sets security headers, and login, upload, analysis, and summary operations have rate limits.
- Login input and Gemini response payloads are validated with Zod.
- Uploads are limited by size, number of files, fields, and parts, and the backend checks PDF extension, MIME type, header, and trailer.
- Gemini is called from the backend only. The prompt treats PDF text as untrusted evidence and disallows diagnosis, treatment recommendations, inferred causes, and invented reference ranges.
- Gemini citations are checked against the actual extracted page text. Readings are retained only when their cited text contains the requested fields.
- Error responses use safe, stable codes. Unexpected exceptions are logged generically and returned as `INTERNAL_ERROR` without private details.

## Testing and Validation

Run the complete repository checks with:

```bash
npm test
npm run build
```

The current test suite covers:

- health responses for ready and unavailable MongoDB states;
- invalid configuration and the 404 error envelope;
- suppression of unexpected exception details;
- extraction from the actual sample PDF bytes;
- page-quote and structured-reading citation validation;
- library summary recovery of measurements from PDF text;
- preservation of missing flags rather than inferring high/low status;
- server-owned synthetic demo report handling; and
- frontend comparison grouping by matching test name and unit.

The MongoDB-backed upload/download ownership test is skipped unless `MEDITRACK_TEST_MONGODB_URI` is set. The current test command does not call Gemini and does not require a MongoDB connection for the non-skipped tests.

## Screenshots and Demonstration

No screenshots or public demo URL are committed in the repository. The local demonstration uses the Vite UI, the seeded demo accounts, and the synthetic PDFs in [`doc/`](./doc/). This README does not include fabricated screenshots or an invented deployment link.

## Deployment

The repository currently supports a frontend production build:

```bash
npm run build
```

This generates the frontend bundle in `dist/`. The backend is started with:

```bash
npm run start --workspace backend
```

The backend must have a reachable MongoDB instance and production environment variables. In production, the server does not bind only to localhost and enables secure session cookies. The repository does not include a Dockerfile, CI/CD workflow, infrastructure-as-code, or a hosting configuration, so no specific cloud deployment is documented here.

## Current Limitations

- The application supports text-based PDFs only. Scanned PDFs require OCR, which is not implemented.
- The upload size is configurable only between 1 and 25 MB, and extraction is limited to 20 pages and 40,000 extracted characters.
- AI analysis is optional and depends on a configured Google Gemini API key and reachable provider quota.
- The UI supports sign-in for seeded accounts; there is no registration or profile-management route.
- There is no chat, retrieval-augmented generation, vector index, embeddings pipeline, audit log, or conversation history in the current code.
- The current database access uses native collections and GridFS metadata rather than the Mongoose model set proposed by the architecture brief.
- The prototype has no malware scanning for uploaded files.
- There is no committed screenshot set, public demo, deployment automation, or production hosting configuration.
- AI output is educational and source-grounded but still requires human and clinical review; it is not medical advice.

## Future Enhancements

Based on the current structure, realistic next steps are:

1. Add OCR and stronger file scanning before enabling broader document types.
2. Add a registration/profile flow and an explicit account lifecycle policy.
3. Add end-to-end browser tests for sign-in, upload, extraction, analysis, comparison, and deletion.
4. Introduce a retrieval and chat layer only after defining strict ownership filters, citations, retention, and audit requirements.
5. Add a reproducible deployment target, health probes, secret management, and CI checks.

## Documentation

- [Architecture and API specification](./doc/MediTrack_AI_Architecture_and_API_Spec.md) - broader product brief, planned architecture, API contracts, safeguards, and acceptance criteria.
- [Backend package manifest](./backend/package.json) - backend scripts and runtime dependencies.
- [Frontend package manifest](./frontend/package.json) - Vite scripts and browser dependencies.
- [Environment template](./backend/.env.example) - local configuration names and safe placeholders.

## Author and License

No author or license file is declared in the repository. No license is inferred here.
