# Advanced Fashion DNA · local research build

## Try the scanner

Open /dna, upload one authorized JPEG or PNG and wait for the existing whole-image comparison. Select Scan this outfit. Use the overlay or the named keyboard controls to inspect predicted regions. Adjust mask intensity, inspect the measured swatches and select a linked candidate to open the Terminal. The timeline orders retrieved references by earliest known year and preserves their display dates. Its steps are individual photographs, with no interpolation. The nearest-match buttons locate evidence in the timeline. Clear upload discards the browser state. To keep a copy, export a portrait (1080 × 1350) or story (1080 × 1920) PNG. The file contains the supplied photograph, sampled palette, candidate labels and reference citations. Do not share a report without rights to the submitted photograph.

No hosted AI, accounts, uploaded image persistence, training or public publishing. Whole-image search and an explicit scan are two separate in-memory requests. Spring shares its 12 uploads/minute limit and single upload slot between them. The private Python process rejects concurrent image encoding. Image data is limited to four million bytes and 12 megapixels. Animated uploads are rejected. Pillow normalizes EXIF orientation and removes metadata before analysis. The response uses Cache-Control no-store. Browser exports are rasterized afresh. Keep inference private. Use TLS, access controls and a user-aware limiter before exposing this single-host development setup.

## Models and deployment

Continue using [the existing private index](fashion-dna.md) and the CPU dependencies in services/dna/requirements.txt. Use a local Hugging Face cache with the pinned CLIP text and vision models, HF_HUB_OFFLINE=1 and the private DNA_INDEX. For segmentation set DNA_PARSER to a private directory containing config.json and model.safetensors from [SegFormer B0 Clothes](https://huggingface.co/mattmdjaga/segformer_b0_clothes/tree/7142c7f9d2be9ee39a47bd2091ad9d5fbe61bb1b). The 14,901,232-byte safetensors hash is enforced in scanner.py. No remote code is loaded. In containers mount this directory read-only in inference and set DNA_PARSER there. Without it the service supports whole-image analysis only. Restart inference after changing weights. Launch from services/dna with python -m uvicorn app:app --host 127.0.0.1 --port 8091 --no-access-log. Set DNA_URL in Spring when using another loopback port.

The model card declares MIT and cites ATR human parsing. Check upstream training-data and backbone conditions before redistribution or commercial deployment. No weights are committed. [FashionCLIP](https://huggingface.co/patrickjohncyh/fashion-clip) and [Marqo FashionSigLIP](https://huggingface.co/Marqo/marqo-fashionSigLIP) are promising retrieval alternatives. The respective cards specify MIT and Apache 2.0. Full safetensors weigh approximately 605 and 813 MB. Neither was downloaded or benchmarked. Their embedding spaces require separate reindexing. [Grounding DINO](https://github.com/IDEA-Research/GroundingDINO) plus [SAM 2](https://github.com/facebookresearch/sam2) would add detector and mask inference. Review checkpoints and dataset conditions separately from code licenses. No performance claims for these alternatives.

## Evidence rules

The parser uses 512 px normalized inputs. At most five semantic class masks pass a minimum 0.6% of image pixels and mean top-class probability of 0.5. Footwear is combined. Same-class garments and multiple people can merge. This is semantic parsing, with no instance separation. The score is an uncalibrated mean over predicted pixels. A selected mask is composited on neutral grey and padded to a square for CLIP, compared to whole archive photographs. Spring rechecks eligibility and digest for each returned reference. Results include up to six runway and six museum matches per view. Scores are cosine similarity only.

Vocabulary 1.1 has 43 terms. The existing 19 analytical terms remain distinct from 10 parser categories, five patterns, five material appearances and four aesthetic prompts. The last 24 cannot become Terminal symbols from scanner results. The existing candidate thresholds are exploratory and uncalibrated. Measured colors describe image pixels including lighting. Material composition, authorship, style identity and influence cannot be established. The reading is a deterministic summary of model outputs and retrieved records. One qualifying instrument can show a linked annual observation via the existing grouped API. No language model or forecasting is used.

## Evaluation

From services/dna run python evaluate_scanner.py with the reviewed local collection, protected libpq settings and CPU models above. It checks the expected image digest prefixes. No private images are saved. The annotations are coarse polygons drawn from a review of the photographs, with one target per example. They are not expert-certified or an exhaustive instance dataset.

| Local key | Target | Class-matched mask IoU |
| --- | --- | --- |
| 1 | Dress | 0.853 |
| 3 | Skirt | 0.000 |
| 8 | Dress | 0.876 |
| 10 | Upper garment | 0.739 |
| 11 | Dress | 0.802 |

Four targets matched at IoU ≥ 0.5. Mean IoU was 0.654 including the missed skirt. The parser merged the skirt with the top as a dress. Extra masks, including an upper garment on key 11, were not scored for precision. No private selfie evaluation or validated attribute accuracy is available.

The reviewed retrieval criterion was a prominent floor-length flared or trailing lower silhouette. Five positives (1, 3, 5, 8, 11) were queried against all 11 runway frames excluding the query. In 15 top-three slots, whole-image CLIP retrieved five positives and mean-pooled final SegFormer features retrieved eight. The latter took 6.633 seconds for 11 descriptors including model initialization. Among the three queries with outlined, correctly identified matching garments, masked CLIP retrieved five positives in nine slots against three for whole CLIP. Selection excludes a failed skirt detection. This is an exploratory single-criterion pilot. Keep the full CLIP index until broader review covers diverse silhouettes, independent shows and ordinary outfit photos.

A direct local CPU scan of the Basil Soda photo took 17.322 s cold and 1.333 s on one repeat, including loopback request time. These are individual runs, not throughput estimates. The CC0 Accra example produced a blue candidate and retrieved a 1901 Evening coat. The archive query itself is eligible for uploaded-photo search. The evaluation explicitly excludes self matches.

Run the existing disposable PostgreSQL suites and apps/web tests/scanner.spec.ts. Synthetic browser fixtures check selection, instrument navigation targets, evidence counts, clear and both PNG dimensions. The live flow was also exercised at 390 and 1360 px with an authorized CC0 image. No private upload screenshots belong in Git.

Next work prioritizes a grounded analyst with allowed evidence IDs and validated claims. Keep forecasts withheld until longitudinal evidence supports backtesting.
