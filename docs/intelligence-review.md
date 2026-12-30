# Intelligence expansion · December 2026

See [the analyst controls](analyst.md) for the first milestone. The existing design, NumPy rankings and CLIP whole-image space remain. No weights, uploads, private indexes or evaluation photos are part of this repository.

## Acquisition ledger

Four new 500 px renditions, 318,191 bytes total, by Christopher Macsurak under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Each source revision explicitly records a successful independent FlickreviewR 2 check on July 11, 2022 against the original photographer account. The direct Flickr pages did not yield machine-readable licensing data during this review. Public runway context only, no endorsement or personal identification. Review restrictions separately for advertising.

| Local key | Evidence and credited source | Description |
| --- | --- | --- |
| 12 | [Revision 882908169](https://commons.wikimedia.org/wiki/Special:PermanentLink/882908169) · [original](https://www.flickr.com/photos/christophermacsurak/51901299531/) | Gold-toned cutout dress |
| 13 | [Revision 1121948785](https://commons.wikimedia.org/wiki/Special:PermanentLink/1121948785) · [original](https://www.flickr.com/photos/christophermacsurak/51901628994/) | Cutout top, shorts and boots |
| 14 | [Revision 1048258838](https://commons.wikimedia.org/wiki/Special:PermanentLink/1048258838) · [original](https://www.flickr.com/photos/christophermacsurak/51000376646/) | Dark tailored suit |
| 15 | [Revision 1048258468](https://commons.wikimedia.org/wiki/Special:PermanentLink/1048258468) · [original](https://www.flickr.com/photos/christophermacsurak/50999673713/) | Red bodice and sheer striped skirt |

Frames 12–13 add to [Roberto Cavalli FW22](https://www.vogue.com/fashion-shows/fall-2022-ready-to-wear/roberto-cavalli). Frames 14–15 accompany a new [Alexander McQueen FW18 edition credited to Sarah Burton](https://www.vogue.com/fashion-shows/fall-2018-ready-to-wear/alexander-mcqueen). The photographer's collection descriptions and independent coverage establish the season. The McQueen files have 2021 metadata dates. Capture dates remain unresolved. No publisher photographs or article text were imported.

102 editions, 26 house or institutional credits, six distinct explicit designer credits. There are 15 runway photos from five events (2012 two, 2018 two, 2022 four, 2023 seven) and ten separate Met references. Calendar facts do not prove photographic coverage. 1,172 pending at one queue snapshot, six rejected and eight published through review. Discovery continues. Distinct Commons hashes can refer to alternate crops of the same original. Check photographer IDs before new approvals.

## Region retrieval

Flyway V6 authorizes a narrow derivative input view with explicit license and independent storage, display, embedding and redistribution gates. Set DNA_PARSER in the processing worker as well as inference. Run python garment_index.py inside services/dna with private libpq settings and cached weights, or let process.py refresh after queue jobs. Signed picture keys recover parent images and collection IDs through active_regions. Only derived attributes and normalized region vectors are kept, never masks, garment crops or private query vectors. Feature spaces include the CLIP revision, parser, preprocessing and taxonomy versions. A new compatible 512-dimensional space can coexist with previous versions. For other dimensions use a separate representation. Withdrawal hides entries immediately through the eligibility join. No old bytes are erased automatically.

POST /api/dna/scan still supplies whole-frame evidence. garmentMatches is aligned with views. Same-class retrieval uses an exact database dot product on normalized vectors within one model space and returns at most 12 references. The browser never receives query embeddings. Current implementation is appropriate for this small archive. Measure query latency before scaling the SQL scan to a large collection. On initial processing 25 inputs produced 59 regions, then zero inputs required reprocessing. Eight categories were returned. Category gating is optional because a segmentation error can suppress relevant results.

Vocabulary 1.2 contains 81 terms, 19 historical chart instruments and 62 scanner-only terms. The additional 38 terms use independent paired featuring/without prompt contrasts with uncalibrated thresholds. At most three tentative labels per new group are displayed. These remain uncertain or unknown. Never use them as verified material composition or historical observations.

## Evaluation protocol

Run python evaluate_regions.py with the private 15-image snapshot, DNA_PARSER, HF_HUB_OFFLINE=1 and OMP_NUM_THREADS=4. STREET_REVIEW may point to a private folder of 250 px JPEG thumbnails named by Commons page ID. The following images were used only for the separate non-runway evaluation. Each is a resized [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) image with a passed Flickr review.

- [Eric Fischer, Bad mirror selfie](https://commons.wikimedia.org/wiki/Special:PermanentLink/885622425), 76844748
- [Sergio Miranda, Street fashion](https://commons.wikimedia.org/wiki/Special:PermanentLink/998070535), 85722876
- [Oregon Department of Transportation, The mirror selfie](https://commons.wikimedia.org/wiki/Special:PermanentLink/1181563487), 95451509
- [Anastasia Pavlenko, street fashion](https://commons.wikimedia.org/wiki/Special:PermanentLink/1121639731), 146674466
- [Anastasia Pavlenko, street fashion](https://commons.wikimedia.org/wiki/Special:PermanentLink/1137043401), 146674479

Presence is per image and category, not box-level average precision. Reference labels are single-reviewer judgments, including ambiguous garments. Polygons approximate visible garment extent. Missing target class scores zero. Semantic masks can merge multiple layers. There is no held-out expert benchmark.

| Set | TP / FP / FN | Precision | Recall | Mean target IoU |
| --- | --- | --- | --- | --- |
| 15 runway frames | 23 / 8 / 9 | 74.2% | 71.9% | 0.657 on 9 polygons |
| Five everyday photos including two mirror selfies | 10 / 0 / 5 | 100% | 66.7% | 0.473 on 5 polygons |

The distant mirror subject was missed. The other mirror bag scored 0.276. Dark layers and small accessories remain difficult. Five of nine reviewed color cases cleared candidate thresholds, all five matched the reference color. Four abstained. The other attributes lack a meaningful accuracy estimate. Median runway parsing was 0.299 s. Peak evaluation process working set was approximately 1,094 MiB. These measurements exclude the separate application and language model.

For five reviewed long silhouettes, largest-region queries against full frames yielded six relevant matches in 15 top-three slots. Against largest-region vectors they yielded five. Both exclude self. This comparison isolates crop choice and does not measure the UI's additional category restriction. Keep the original baseline.

[SegFormer B2 Clothes](https://huggingface.co/mattmdjaga/segformer_b2_clothes) is a larger parser candidate. [Fashionpedia](https://github.com/cvdfoundation/fashionpedia) provides detailed mask and attribute labels subject to separate underlying rights. [FashionCLIP](https://huggingface.co/patrickjohncyh/fashion-clip) and [FashionSigLIP](https://huggingface.co/Marqo/marqo-fashionSigLIP) require separately provisioned weights, isolated spaces and a fresh baseline comparison. Only local LLM weights were authorized this round. No new vision checkpoints, untrusted remote code or paid inference were used.
