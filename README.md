# Leurn Ontology Viewer

A free, read-only browser visualiser for inspecting OWL 2, Turtle, RDF/XML, JSON-LD, and BFO 2020 ontologies directly on your own machine.

Live instance: [https://viewer.leurn.co](https://viewer.leurn.co)

Everything happens inside the browser tab. When you drop or open a file, the parser runs client-side with zero uploads, no backend, and no account required (which matters when you are looking at an internal schema and do not want to send it anywhere).

## Supported formats

The viewer parses the following serialisations directly in memory:

- Turtle (`.ttl`)
- OWL / RDF/XML (`.owl`, `.rdf`, `.xml`)
- JSON-LD (`.jsonld`)
- Manchester OWL syntax (`.omn`)

You can inspect class hierarchies, object and data properties, individuals, annotations, and stratified upper-ontology views (with BFO 2020 category markers) without installing Java or a desktop editor.

## Built-in public samples

If you just want to see how the visualiser behaves before loading your own file, three small public ontologies are bundled in `src/samples/`:

1. **Consignment FX-204**: a compact BFO-aligned modelling example inspired by our experiment on how natural-language definitions guide LLM classification (see [Where definitions lead AI astray](https://www.leurn.co/post/where-definitions-lead-ai-astray) and the companion repository [bfo-definitions-llm-experiment](https://github.com/cdcc-jpg/bfo-definitions-llm-experiment)).
2. **BFO 2020 Starter**: a minimal core hierarchy covering continuants, occurrents, qualities, roles, and information entities so you can check how upper-ontology stratification renders.
3. **Supply Chain Batch**: a small manufacturing and batch-tracking graph showing how physical batches, sites, processes, and records connect in practice.

## Viewer vs full workbench

This repository publishes only the read-only browser visualiser. For active ontology engineering (authoring, automated checking, and query work), Leurn maintains a separate commercial workbench.

| Capability | Free Browser Viewer (`viewer.leurn.co`) | Full Leurn Ontology Workbench |
| --- | --- | --- |
| Zero-upload local parsing (`.ttl`, `.owl`, `.rdf`, `.xml`, `.jsonld`, `.omn`) | Included | Included |
| Class hierarchy, entity inspector, stratified & axiom-lens graph views | Included | Included |
| BFO 2020 semiotics & Daylight / Nocturne themes | Included | Included |
| Reasoner & MUPS unsatisfiability proofs | Not included | Included |
| SHACL validation | Not included | Included |
| SPARQL 1.1 queries | Not included | Included |
| OWL 2 visual authoring & refactoring | Not included | Included |
| macOS desktop app & IDE sync | Not included | Included |

More background on the wider tooling and methodology sits at:

- [Leurn](https://www.leurn.co)
- [Leurn Ontology Workbench](https://www.leurn.co/ontology-workbench)
- [Knowledge Engineering at Leurn](https://www.leurn.co/knowledge-engineering)
- [BFO definitions LLM experiment](https://github.com/cdcc-jpg/bfo-definitions-llm-experiment)

## Local development

Node.js 22 (or newer) and npm are enough to run the app locally:

```bash
npm ci
npm run dev
npm run typecheck
npm run build
```

## Self-hosting and custom domain

The included GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) typechecks, builds, and publishes `./dist` to GitHub Pages on every push to `main`.

To serve the viewer on a custom domain such as `viewer.leurn.co`, configure a DNS record of `CNAME viewer -> cdcc-jpg.github.io`, enable **Enforce HTTPS** in the repository's GitHub Pages settings, and keep `public/CNAME` containing `viewer.leurn.co` so every build preserves the domain binding.

## Attribution & Third-Party Licences

Third-party ontology attributions (BFO 2020, IAO, and IES4) and bundled runtime dependency licences are documented in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Licence

MIT Licence. Copyright (c) 2026 Leurn Ltd.
