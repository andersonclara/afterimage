# Editorial frontend

The React and TypeScript app lives in apps/web. React Router owns page routes and the browser URL owns archive filters and pagination. API requests use the existing Spring endpoints through Vite’s same-origin development and preview proxy. The client cancels obsolete reads when search or route parameters change. The frontend uses a system sans-serif stack with a black-and-white palette. Fixture illustrations are shown in grayscale, and their detail pages link to the original colors for comparison with reviewed color tags.

## Run the demo

1. Start PostgreSQL, import the included manifest, and start the Spring API with `--afterimage.archive.show-fixtures=true`. Follow [the archive runbook](archive.md) for the commands.
2. With Node.js 24 or newer, change to apps/web. Run `npm ci` and `npm run dev`. In Windows PowerShell, use `npm.cmd` if PowerShell blocks the npm script shim.
3. Open [the local frontend](http://127.0.0.1:5173/). Vite forwards /api to http://127.0.0.1:8080 by default. Set AFTERIMAGE_API_TARGET when the API uses another local port.
4. Open Archive, search for “studio,” and filter by Spring / Summer and 2024. Open Ivory Study to see its attribution and related collection. On the look record, selecting an attribute opens the filtered archive.

The homepage workspace switches among Runway Archive, Fashion DNA and Trend Intelligence. Archive search opens a results page with the query in the URL. The Fashion DNA page links to archive records through reviewed attributes while image similarity is in development. The Trend Intelligence page shows live archive counts by season and links to the underlying looks. Reviewed-attribute trends and coverage analysis are a separate milestone.

The three illustrations are original development fixtures. They are labeled on the homepage, in the archive and on record pages. Season counts include any fixtures made visible by the API.

## Verify

Run `npm run build` to type-check and build the production assets. Playwright serves this build on port 15173. Rebuild after edits. Prefer the [isolated runner](rotation.md#regression-tests). For manual end-to-end tests, seed a dedicated database with only the development manifest, start the API and make it available through the Vite proxy. Run `npx playwright install chromium`, then `npm run test:e2e`. Set AFTERIMAGE_BROWSER_CHANNEL to msedge to use an installed Edge browser. The suite exercises desktop and mobile Chromium viewports against the database-backed API, including back and forward navigation, fixture attribution, failure recovery, and keyboard access to the skip link.

The development and preview servers provide SPA fallback and the local API proxy. Production hosting must serve index.html for frontend routes and forward /api to Spring. Vite’s preview server is intended for local verification.

