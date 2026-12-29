# Private Commons review

Run from services/dna with protected operator libpq settings. Discovery continues to enqueue metadata. No public review routes are exposed.

```sh
python triage.py --runway --unique --screen --license "CC BY 2.0" --page 1
python triage.py --find McQueen
python review.py --find Cavalli
python triage.py --previews /private/grants.json --output /private/review.html
python triage.py --batch /private/decisions.json
python triage.py --batch /private/decisions.json --apply
```

The metadata view ranks up to 5,000 rows in pages of 20. Runway, context and unresolved tags come from title, description and category keywords. Priority uses named houses. Dates and possible editions are hints only, based on explicit names and adjacent years. The license switch matches the recorded tag exactly. Screen checks completeness and supported CC0 or CC BY URLs. It cannot establish ownership, personality rights or event identity. Unique groups identical source SHA-1 values. Alternate crops can have different hashes. Check them manually.

For up to 12 thumbnails, supply a private JSON array. Each entry needs page, revision, sha1, privatePreviewAllowed set to true and an HTTPS previewEvidence URL documenting authorization to retain a private preview. The tool rechecks revision, attribution, license and hash, then fetches a bounded Wikimedia JPEG. It writes an offline HTML sheet with escaped metadata outside the repository. Do not publish this file. Withhold previews if authorization is unclear.

A batch is a JSON array of 1–20 independent decisions. Each requires page, revision, action (approve or reject) and a nonempty reason. Each approval additionally requires sha1, verified collection ID in collection, author, caption and separate HTTPS original, licenseEvidence and eventEvidence fields. Set creatorVerified, subjectRights, embedding, storage, display, redistribution and eventVerified individually to true only after independent checks. A reviewer must inspect the original photographer's grant, identity, subject and event. These fields are attestations. Software cannot validate their truth. Partial permissions must stay withheld. Keep personal information and secret links out of evidence.

Default batch mode rolls back. With --apply the entire batch is transactional. Invalid cases, changed state and accepted duplicates block the batch. The existing worker rechecks the source before publishing and generating archive jobs. Restart discovery after upgrading review.py. Monitor failed decisions separately.

The initial count of 727 was stale. One later snapshot contained 989 pending, including 319 runway leads, 68 contextual and 602 unresolved. Of 464 passing the metadata screen, 186 were runway leads, 79 of those mentioned priority names. There were 90 possible edition matches and zero repeated exact hashes in that snapshot. Nothing was promoted by this analysis.
