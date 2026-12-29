# M2.5 source audit and integration plan

Reviewed 2026-12-28. This inventory records candidate sources. Listing a file does not grant permission to display, embed or redistribute it. No external dataset has been ingested.

## Runway sources

[traopia/vogue-runway](https://huggingface.co/datasets/traopia/vogue-runway) at 8361fe2f64ba68e682d172ad85941945ccd786d3 and [runway-edit26/vogue-runway](https://huggingface.co/datasets/runway-edit26/vogue-runway) at cd15005b258f06922921add54e9708437d996d2b each report 1,710,702 rows through the Hugging Face size API. Treat these as overlapping candidates. No unique earlier link was supplied. The cards describe a March 2023 Vogue scrape via [Internet Archive](https://archive.org/details/VogueRunway_dataset). The viewer sample includes designer, season, year, category, nullable city, section, dimensions, size, aesthetic score, tags, URL, filename and key. Collection and atmosphere shots coexist. A row is not necessarily a runway look. No reliable look number, separate creative director or reviewed garment attributes were established.

Both repositories list VogueRunway.parquet, VogueRunway_image.npy and vogue_all_data_emb.parquet. The card describes clip-retrieval ViT-B/32. No license was returned in card metadata. Hold images and embeddings out of the product. If authorized later, verify row alignment, checkpoint, transform and normalization, then compare paired vectors and top-k overlap on a reviewed subset in separate indexes.

[FashionDB](https://huggingface.co/datasets/traopia/FashionDB) at 32fd55d64ec049cfdc2cf8463ac3b963d3285bfb describes 7,992 ready-to-wear shows across 358 houses from 1988–2025 in data_vogue.parquet. The repository also contains derived variants, designer and house tables and fashion_clip.npy. Do not count all file rows as distinct shows. [Collection code](https://github.com/traopia/FashionDB) documents the source. Card metadata supplied no license. Use chronology only after permission and fact checks. Exclude editorial text, covers and linked photography. A house credit alone cannot establish who directed a collection.

## Other candidates

| Source | Decision |
| --- | --- |
| [Fashionpedia](https://fashionpedia.github.io/home/data_license.html) | Ontology and annotations are CC BY 4.0. Preserve attribution, version and modifications in a reviewed taxonomy crosswalk. Clear image rights separately. |
| [DeepFashion2](https://github.com/switchablenorms/DeepFashion2/issues/3) | Noncommercial research restrictions. Obtain and review the access agreement before use. Isolate any permitted matching evaluation from public search. Garment identity is not historical relevance. |
| [The Met Open Access](https://www.metmuseum.org/hubs/open-access) | First pilot candidate. Use the [collection API](https://metmuseum.github.io/) for Costume Institute objects. Require public-domain designation and an eligible Open Access image. Record accession, credit, source URL and CC0 evidence. Never infer a runway season from a museum date. |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Review each file revision, author, original source, license URL, attribution, share-alike and subject restrictions. Start with verified public-domain or CC0 files. |

## M3A acceptance criteria

1. Stage source revision and external ID separately from canonical house, person, dated role, show, look and museum object. Keep uncertain dates and conflicting assertions with citations.
2. Track metadata, research, embedding, public display and redistribution permissions independently. Default to withheld. Enforce permissions before indexing and again when serving. Retain withdrawal history.
3. Pilot at most ten reviewed Met records after verifying each object. Deduplicate by source ID and image digest. Route ambiguous cross-source links to human review. Never auto-merge solely on normalized names.
4. Reimport twice and compare counts, attribution and checksums. Test withheld content, license changes, fixture exclusion and missing dates. Report coverage and missingness before making historical comparisons. Keep source payloads, model weights and credentials outside Git.
