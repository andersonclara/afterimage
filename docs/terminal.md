# The Index and Terminal · Milestone 2

The Index links the editorial cover, recent editions, approved image research and the instrument strip. The strip lists machine candidates seen in the current runway picture page, refreshed when the page loads. It is a sample, with no implied market trend. It uses original image colors and existing attribution. Scheduled dates remain distinct from shows. The underlying archive is described in [modern expansion](modern-expansion.md).

## Reading the chart

Open /trends?symbol=COLOR.BLUE. Search the 19 [v1 instruments](intelligence-foundation.md) by ID or term. Enter selects the first match. Watch saves the instrument ID only in this browser under afterimage.watch.v1. Select Watching to remove it. No user account, synchronized watchlists, alerts or upload storage are involved.

Dots measure matching photos divided by classified photos for the selected collection year. A second series uses outlined squares and dashed lines. For a two-house comparison, filter the primary sample to a house, then choose a comparison house. Designer and season comparisons work the same way. All other filters remain fixed. A comparison instrument instead retains all filters. The chart uses the archive's collection year, including for shows staged the prior year. Each annual point may combine multiple seasons. Filter to one season to compare it year over year.

Hover over the plot or move the slider with arrow keys. The gallery follows the primary selection with up to 24 matching photographs, links to collection records and individual source credits. The three-year mean weights three consecutive annual shares equally and abstains at gaps. No line bridges a missing year. A zero requires a positive denominator. Mixed classifier versions suppress plotting. No forecast, lifecycle classification or historical influence claim is available from this sample.

## API and performance

GET /api/trends?group=year&dimension=color&label=blue&start=2012&end=2027 returns grouped counts. Add row=2023 for evidence. Optional exact filters are house, designer, season, week and kind (collection type). Date windows are inclusive and at most 30 years. Omit both bounds for the original paginated endpoint. The models field provides up to two distinct classifier versions as a compatibility check. Counts, model check and evidence use one repeatable-read transaction per request. The UI fetches a comparison only when selected, aborts superseded requests and delays gallery requests 130 ms while scrubbing. No new dependencies, migrations, image sources or credentials.

## Reproduction

Run npm run build in apps/web and bash scripts/test-archive.sh from the root. The synthetic browser cases cover search, gaps, reduced motion, watchlist reload and zoom. With the local archive running, run node apps/web/scripts/check-runway.mjs and node apps/web/scripts/check-museum.mjs. For the reviewed snapshot, COLOR.BLUE in 2023 has two matches from four classified photographs. Step left once to 2022 for zero of two. Both samples represent a single event. Compare COLOR.BLACK and use the Roberto Cavalli house filter. Narrow the screen to 390 px and repeat with keyboard navigation.

Garment-category filtering requires actual garment labels. Collection type is separate. Watchlists currently save instrument IDs only. The chart does not estimate statistical significance. Broader independently reviewed coverage is required before enabling directional headlines, recurrence or forecasting.
