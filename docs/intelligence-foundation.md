# Intelligence foundation · Milestone 1

## Baseline and boundaries

Review includes 90b91f3 and the uncommitted [modern expansion](modern-expansion.md), including Flyway V5. Spring serves filtered catalog pages and grouped trend counts. The review queue checks Commons evidence before publication. Python workers build a private CLIP index and four sets of top-prompt predictions. Fashion DNA handles transient uploads and exact cosine search. These remain the authoritative paths. No new schema, tracking, model calls or image permissions in this milestone.

The local snapshot has 101 editions including 79 calendar-sourced records, four photographed shows, 11 runway images and ten separate museum references. Seven runway photographs share one event. Across the 44 runway prompt decisions, only 13 cleared the candidate thresholds. The 19 uncertain and 12 unknown outcomes cannot establish absence. Neither independent looks nor seasonal representativeness are established. Keep forecasting, trend alerts, designer signatures and automated interpretation withheld. Do not interpolate across missing seasons.

## Instrument contract

[Taxonomy v1.0](../apps/web/src/instruments.json) mirrors 19 independent project prompt terms across four dimensions. Use uppercase DIMENSION.LABEL with spaces replaced by underscores, for example SILHOUETTE.STRAIGHT_CUT. Persist the vocabulary version separately from the classifier version. Never repurpose a published ID. Additive terms require a minor version and changed meanings require new IDs and a major version. The Python contract test guards drift. Unrecognized labels receive no instrument ID. For future entity filters use HOUSE.<house ID>, DESIGNER.<person ID> and COLLECTION.<edition ID> only with verified identity. Legacy credits may identify institutions. Do not derive identity from names or map an apparent texture to actual fiber content.

## Measurement specification

Current charts compute **photo-level candidate share**. For each group and dimension, N counts eligible photographs with a candidate, K counts those assigned the selected label. Display K/N with both counts, alongside the eligible photo total E. Classifier coverage is N/E. Missing denominators are undefined. A zero requires N greater than zero. A competing top prompt is not a reviewed negative. Repeated views of the same outfit can affect results. Museum references stay in their own row.

Definitions for later analytical services follow. They are not enabled signals. Use a single model revision, taxonomy version, evidence class, season convention and rights snapshot. Reject comparisons across version boundaries unless both cohorts were rescored consistently. Report counts, source mix and missingness with every estimate.

| Metric | Definition and restrictions |
| --- | --- |
| Look prevalence | Reviewed positives divided by reviewed positive plus negative distinct looks for a given trait. Resolve repeated shots to a verified look before counting. Exclude unresolved labels. |
| Collection prevalence | Share of assessed collections with at least one verified positive look. A negative collection requires full assessment. Report incomplete collections separately. |
| House-balanced prevalence | Average look prevalence across assessed collections within each house, then average those house means equally. Report the represented house count. |
| Momentum | 100 times the difference in house-balanced proportions between adjacent comparable seasons on a fixed house panel, in percentage points per season. Missing intervening seasons break the series. |
| Adoption breadth | Count distinct verified houses with a positive collection. For proportions divide by houses assessed to positive or negative status. Exclude institutions and unidentified credits. |
| Relative strength | 100 times the difference in prevalence between a selected cohort and the explicitly named disjoint comparison cohort in the same season. |
| Variability | Sample standard deviation of adjacent momentum values across a stated contiguous window with at least two changes. |
| Recurrence | One minus the square root of base-two Jensen-Shannon divergence between normalized present and earlier house-balanced distributions on the same mutually exclusive attribute vocabulary. Report season pair and lag. Empty distributions are undefined. |
| Convergence | Apply the same distribution similarity between two houses, then subtract the prior comparable season's similarity. A positive change indicates increased resemblance only. |
| Lifecycle | Withhold until a reviewed multi-season panel supports calibrated change thresholds and uncertainty estimates. Require repeated increases for emerging, increasing positive momentum for accelerating, repeated decreases for declining and measured recurrence after a documented gap for recurring. No default mature classification. |

## Presentation and licensing

The shared foundation uses the gemstone tokens, existing fluid frame and grids, system display, editorial serif and monospace stacks. No font files are distributed. Native buttons provide keyboard selection, printed fractions back the bars, dashed tracks mark missing evidence and reduced motion removes transitions. Photographs stay unfiltered.

Keep HTML and CSS for categorical charts. Prefer SVG for sparse time series and reserve Canvas for dense overlays with equivalent accessible controls. [Lightweight Charts](https://tradingview.github.io/lightweight-charts/docs) would require Apache 2.0 compliance, NOTICE attribution and a TradingView link. [D3](https://github.com/d3/d3/blob/main/LICENSE) requires its copyright and permission notice. [Motion](https://github.com/motiondivision/motion) and [React Three Fiber](https://github.com/pmndrs/react-three-fiber) use MIT licenses with notice requirements. None is bundled here. No 3D requirement justifies a renderer.

## Verification

Run npm run build in apps/web. Run bash scripts/test-archive.sh from the repository root with Docker available. The foundation Playwright cases use browser-local synthetic responses only. In services/dna run python -m unittest test_vocabulary. Use [the pilot checks](contemporary-runway.md#verification) for the full database suite and local image verification.

Open /trends at 390 and 1360 pixels. Select color and blue, group by fashion week, and press Enter on a row to inspect evidence. Compare a dashed missing row with the measured zero in the synthetic test. Switch dimensions and confirm the group selection clears. Enable reduced motion and inspect the chart again. Follow a credited photograph to its source. Upload only an authorized image on /dna.

Next milestone can add instrument search, a time axis with explicit gaps, persistent watchlists and scoped evidence retrieval without asserting trend direction.
