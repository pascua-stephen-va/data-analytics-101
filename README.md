# Data Analytics 101

An interactive, **Material 3 Expressive** web laboratory and curriculum portal built for **Virtual Assistant Services Level III**. Trainees practice spreadsheet transformation and SQL querying inside live browser-based sandboxes with real-time visual feedback, per-account cloud progress sync, verifiable **Module Results** certificates, and instructor-managed class access controls.

## Curriculum Modules

- **Module 1: Transforming Data with Excel** — Full in-browser spreadsheet sandbox with Material 3 Expressive ribbon navigation (`Home`, `Insert`, `Data`, `Formulas`, `View`), formula evaluation (`UPPER`, `LOWER`, `PROPER`, `TRIM`, `SUM`, `IF`, `COUNTIF`, `SUMIF`, `VLOOKUP`, `HYPERLINK`), Flash Fill, Conditional Formatting, Data Validation, Slicers, PivotTable Studio, and a real-time interactive **Bar & Pie Chart Visualizer** with column selection and sheet cross-filtering.
- **Module 2: SQL Around the World** — Hands-on `SELECT`, `FROM`, and case-sensitive `WHERE` filtering across `hello`, `shapes`, and `countries` tables with interactive SVG picture and world map views.
- **Module 3: Ordering and Limiting** — Sorting (`ORDER BY ... ASC/DESC`) and pagination (`LIMIT`) workflows across `moons`, `animals`, and `countries` datasets.
- **Module 4: Successful Movies** — Analytical SQL queries with `GROUP BY`, `COUNT`, `SUM`, `AVG`, and `HAVING` across cinema budgets, box-office revenue, ratings, and MPAA categories.
- **Interactive Lesson Plans & Analytics Dashboard** — Structured curriculum lessons, embedded Freestyle SQL Playgrounds, and a live Curriculum Progress Analytics dashboard.

## Platform Features

- **Per-Account Authentication & Cloud Sync** — Google Sign-In with account-scoped `localStorage` and Firebase Firestore progress synchronization (debounced writes with "cloud wins if newer" merging and clean account switching).
- **Instructor Access Control Panel** — Timed class access codes (both **Auto-Generated** and **Custom Access Code** options), Guided Practice vs. Graded Exam mode (hints hidden), live student gradebook with completion timestamps, one-click Batch CSV export, individual module reset/retake actions, custom date/time schedule editor, live class broadcasts, and duplicate-registration protection.
- **Verifiable Module Results & Export-Only Mode** — Downloadable single-page A4 PDF reports and high-resolution PNG certificates with verification codes, plus 5-minute and 1-minute expiry reminder toasts before seamlessly transitioning into Export-Only Mode so trainees can always export completed work.
- **Material 3 Expressive UI & Adaptive Theme** — Spring-driven transitions via Framer Motion (`motion`) honoring `prefers-reduced-motion`, plus Light, Dark, and Auto system theme modes.

## Tech Stack

- **Vite 6** + **React 19** + **TypeScript**
- **Tailwind CSS v4** + **Framer Motion (`motion`)** + **Recharts**
- **Firebase Authentication & Cloud Firestore**
- **Phosphor Icons**, **html2canvas**, **jsPDF**, **canvas-confetti**

## Getting Started

```bash
# Install dependencies
npm install --legacy-peer-deps

# Start local development server (http://localhost:3000)
npm run dev

# Type-check
npm run lint

# Build production bundle to ./dist
npm run build
```

## Deployment

Pushing to `main` automatically builds and deploys `./dist` to **GitHub Pages** via `.github/workflows/deploy.yml`.
