# Third-Party Notices

This repository incorporates vocabulary subsets, upper-ontology anchor metadata, and open-source runtime dependencies under their respective licences.

## Ontologies and Vocabularies

### Basic Formal Ontology (BFO 2020, ISO/IEC 21838-2)
- **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0) — [https://creativecommons.org/licenses/by/4.0/](https://creativecommons.org/licenses/by/4.0/)
- **Upstream:** [https://github.com/BFO-ontology/BFO-2020](https://github.com/BFO-ontology/BFO-2020)
- **Modifications / Usage:** Subsetted and structurally adapted for bundled sample ontologies (`src/samples/`) and upper-ontology anchor metadata used for visual stratification (`src/vendor/core/bfo.ts`, `src/vendor/core/strata.ts`).

### Information Artifact Ontology (IAO)
- **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0) — [https://creativecommons.org/licenses/by/4.0/](https://creativecommons.org/licenses/by/4.0/)
- **Upstream:** [https://github.com/information-artifact-ontology/IAO](https://github.com/information-artifact-ontology/IAO)
- **Usage:** Standard annotation property IRIs (such as `IAO_0000115` definition and `IAO_0000600` elucidation) are referenced for metadata extraction and display.

### UK MoD Information Exchange Standard (IES4)
- **Licence:** Open Government Licence v3.0 (OGL v3.0) — [https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/)
- **Attribution:** Contains public sector information licensed under the Open Government Licence v3.0. Crown copyright.
- **Usage:** Reference class IRIs and structural anchor metadata for IES4 stratification support (`src/vendor/core/ies4.ts`, `src/vendor/core/strata.ts`).

## Bundled Runtime Dependencies

- **react** — MIT Licence (Meta Platforms, Inc. and affiliates)
- **react-dom** — MIT Licence (Meta Platforms, Inc. and affiliates)
- **lucide-react** — ISC Licence (Lucide Contributors)
