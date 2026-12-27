import { consignmentFx204Sample } from './consignmentFx204Sample.js';
import { bfo2020StarterSample } from './bfo2020StarterSample.js';
import { supplyChainBatchSample } from './supplyChainBatchSample.js';
import type { SampleOntologyDescriptor } from './types.js';

export type { SampleOntologyDescriptor };

export const SAMPLE_ONTOLOGIES: SampleOntologyDescriptor[] = [
  consignmentFx204Sample,
  bfo2020StarterSample,
  supplyChainBatchSample,
];

export const DEFAULT_SAMPLE_ID = consignmentFx204Sample.id;
