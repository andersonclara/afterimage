# Signals and forecast readiness

## Independent signal register

| Measurement | Access and coverage | Frequency, reliability and decision |
| --- | --- | --- |
| House-balanced runway photograph share | Rights-filtered archive, SS and FW only. V7 snapshots keep the classification version. | Updated after processing. A single show and repeated views can bias even a house mean. Never interpret as sales. |
| Calendar completeness | Fraction of reviewed SS or FW editions with a scheduled date. No republished calendar. [FHCM terms](https://www.fhcm.paris/en/terms-of-use) and [FIT/CFDA](https://fashioncalendar.fitnyc.edu/page/cfda) require separate reuse review. | Recomputed per refresh from cited facts. Schedule changes and sparse years make this a coverage control, not demand or proof of a show. |
| Search interest | [Google Trends alpha](https://developers.google.com/search/apis/trends) requires admission. Rolling five-year history. | Daily to yearly aggregation depending on access. Regional normalization, ambiguous terms and search-engine mix can move an index. No approved feed. |
| Editorial frequency | [GDELT](https://www.gdeltproject.org/data.html) and publisher feeds are leads. Check the specific dataset, archive window, quotation and redistribution terms. | Feed-dependent refresh, duplicates, translation and outlet mix. Do not retain articles. Existing metadata-only RSS adapter stays opt-in. |
| Social measurements | [TikTok Research Tools](https://developers.tiktok.com/products/research-api/) require project approval. No approved history or update commitment. | Platform-specific audience, ranking changes, deletions and spam. No collection enabled. |
| Retail assortment | [Merchant API](https://developers.google.com/merchant/api/overview) requires account authorization. No partner export, stock history or SLA supplied. | Feed-dependent replenishment and delisting distort share. Stock availability does not measure transactions. |
| Terminology | [Wikidata structured data](https://www.wikidata.org/wiki/Wikidata:Licensing) is CC0. Page text and images have separate terms. | Continuously edited and historically uneven. Treat a reviewed label and dated source as context. Revision dates cannot establish style emergence. |

Only the two local, independently named signals are materialized. External indicators have no approved integration or validated historical series. The existing RSS/iCalendar connectors stay disabled without explicit feed permission. Prior [source decisions](contemporary-runway.md) and [modern acquisition notes](modern-expansion.md) continue to apply, including the Met, Europeana, official house media, restricted research corpora and photographer attribution requirements.

## Reproduction

Apply Flyway through the Spring API. Run python forecast.py in services/dna with the existing protected libpq settings. The worker also snapshots on successful refresh. Each immutable content fingerprint includes signal, instrument, classifier or source version, aggregation policy and season counts. No user data enters these tables. SS is period 2 times year, FW the next integer. Missing seasons are explicit gaps in construct(). The target is the equal-weight mean of per-house classified-photo shares, with institutional credits excluded. This differs from Terminal photo share. Never join snapshots across different model versions as one training run.

Minimum policy is 30 classified photos and five independent houses per season for at least 20 consecutive seasons. This provisional engineering threshold cannot guarantee representativeness. GET /api/signals/coverage?dimension=color&label=blue reports the latest snapshot's qualifying season count and publication flag. Even a qualifying sample requires independent review before publication. The current archive has no qualifying seasons on any of 19 instruments.

Run python -m unittest test_forecast. The two-season naive method repeats the corresponding season. Simple exponential smoothing initializes at the first observation with alpha 0.3. Both use expanding windows after eight training observations and horizons of one to four seasons. MAE and RMSE are computed in share units. Intervals clip an empirical absolute-error radius to [0,1] using a nominal 80% target and only already observed residuals. Coverage is evaluated after four usable residuals. This is not a guarantee of calibration under distribution shift.

Mechanics only, using the synthetic sequence [.2,.4,.25,.42,.22,.45,.27,.44] repeated four times. At one season the naive MAE/RMSE were .0375/.0415 with .95 interval coverage and smoothing gave .1130/.1159 with .90 coverage. At two seasons the corresponding results were .0361/.0398 and .833, and .0775/.0823 and .889. No synthetic values are loaded in PostgreSQL or displayed as forecasts.

## Unsent permission requests

**Photographers, fashion houses and Condé Nast licensing**

Could you license a limited, attributed selection of full-length runway frames across multiple seasons for AFTERIMAGE research? Please specify the collections, photographer permissions, editorial and subject restrictions, allowed storage periods, thumbnail dimensions, segmentation and crop processing, local embeddings, similarity search, public display, redistribution, fees and withdrawal procedure. We will retain source links and credits and exclude any use you have not authorized.

**Dataset and research partners**

Could you provide a small evaluation split plus a rights statement for the photographs, masks, labels and derived vectors? We would like to benchmark garment parsing and image retrieval on a private CPU host. Please confirm whether aggregate findings may be published, whether checkpoints or vectors may be retained, and any required attribution or deletion schedule. We will not train on or redistribute the supplied images without separate permission.

**Search, editorial, retail or social partners**

May we evaluate a dated aggregate series with no personal identifiers or article bodies? Please specify permitted history, granularity, territories, update cadence, sampling changes, retention, permitted public summaries and attribution. We will report each source independently and will not represent attention or assortment as purchases.
