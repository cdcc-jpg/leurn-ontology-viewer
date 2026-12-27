import type { SampleOntologyDescriptor } from './types.js';

export const BFO_2020_STARTER_TURTLE = `@prefix obo: <http://purl.obolibrary.org/obo/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix ro: <http://purl.obolibrary.org/obo/> .

<http://leurn.co/ontologies/bfo-2020-starter> a owl:Ontology ;
    rdfs:label "BFO 2020 (ISO/IEC 21838-2) Starter Hierarchy" ;
    rdfs:comment "Core upper-level classes, disjointness axioms, and relation properties aligned with BFO 2020 and IAO." .

obo:IAO_0000115 a owl:AnnotationProperty ;
    rdfs:label "definition" .

### =========================================================
### BFO 2020 Upper Ontology Classes
### =========================================================

obo:BFO_0000001 a owl:Class ;
    rdfs:label "entity" ;
    obo:IAO_0000115 "Anything that exists or has existed or will exist." .

obo:BFO_0000002 a owl:Class ;
    rdfs:label "continuant" ;
    rdfs:subClassOf obo:BFO_0000001 ;
    obo:IAO_0000115 "An entity that persists, endures, or continues to exist through time while maintaining its identity." .

obo:BFO_0000003 a owl:Class ;
    rdfs:label "occurrent" ;
    rdfs:subClassOf obo:BFO_0000001 ;
    owl:disjointWith obo:BFO_0000002 ;
    obo:IAO_0000115 "An entity that unfolds itself in time or is the start or end of such an entity or is a temporal or spatiotemporal region." .

obo:BFO_0000004 a owl:Class ;
    rdfs:label "independent continuant" ;
    rdfs:subClassOf obo:BFO_0000002 ;
    obo:IAO_0000115 "A continuant in which other continuants can inhere, and which cannot itself inhere in anything." .

obo:BFO_0000040 a owl:Class ;
    rdfs:label "material entity" ;
    rdfs:subClassOf obo:BFO_0000004 ;
    obo:IAO_0000115 "An independent continuant whose identity is independent of that of other entities and can be maintained through time; includes some portion of matter as part." .

obo:BFO_0000141 a owl:Class ;
    rdfs:label "immaterial entity" ;
    rdfs:subClassOf obo:BFO_0000004 ;
    owl:disjointWith obo:BFO_0000040 ;
    obo:IAO_0000115 "An independent continuant that contains no material entities as parts." .

obo:BFO_0000029 a owl:Class ;
    rdfs:label "site" ;
    rdfs:subClassOf obo:BFO_0000141 ;
    obo:IAO_0000115 "An immaterial entity whose boundaries either coincide with or are demarcated by parts of material entities." ;
    skos:scopeNote "Examples include a warehouse bay, cargo hold, or cleanroom enclosure." .

obo:BFO_0000006 a owl:Class ;
    rdfs:label "spatial region" ;
    rdfs:subClassOf obo:BFO_0000141 ;
    owl:disjointWith obo:BFO_0000029 ;
    obo:IAO_0000115 "An immaterial entity that is a continuant part of the spatial framework occupied by material entities." .

obo:BFO_0000020 a owl:Class ;
    rdfs:label "specifically dependent continuant" ;
    rdfs:subClassOf obo:BFO_0000002 ;
    owl:disjointWith obo:BFO_0000004 ;
    obo:IAO_0000115 "A continuant that depends on one or more specific independent continuants for its existence." .

obo:BFO_0000019 a owl:Class ;
    rdfs:label "quality" ;
    rdfs:subClassOf obo:BFO_0000020 ;
    obo:IAO_0000115 "A specifically dependent continuant that, if it inheres in an entity at all, is fully exhibited whenever the bearer exists." ;
    skos:scopeNote "Temperature, mass, colour, and shape are qualities rather than roles or dispositions." .

obo:BFO_0000017 a owl:Class ;
    rdfs:label "realizable entity" ;
    rdfs:subClassOf obo:BFO_0000020 ;
    owl:disjointWith obo:BFO_0000019 ;
    obo:IAO_0000115 "A specifically dependent continuant that inheres in an independent continuant and is realized through associated processes." .

obo:BFO_0000023 a owl:Class ;
    rdfs:label "role" ;
    rdfs:subClassOf obo:BFO_0000017 ;
    obo:IAO_0000115 "A realizable entity that exists because its bearer is in some special physical, social, or institutional set of circumstances." ;
    skos:scopeNote "A role is externally grounded and optional; losing a role does not destroy the bearer." .

obo:BFO_0000016 a owl:Class ;
    rdfs:label "disposition" ;
    rdfs:subClassOf obo:BFO_0000017 ;
    owl:disjointWith obo:BFO_0000023 ;
    obo:IAO_0000115 "A realizable entity that causes a specific process or transformation in its bearer under appropriate triggering conditions." .

obo:BFO_0000034 a owl:Class ;
    rdfs:label "function" ;
    rdfs:subClassOf obo:BFO_0000016 ;
    obo:IAO_0000115 "A disposition that exists in virtue of the bearer's physical make-up designed or selected to realize a specific process." .

obo:BFO_0000031 a owl:Class ;
    rdfs:label "generically dependent continuant" ;
    rdfs:subClassOf obo:BFO_0000002 ;
    owl:disjointWith obo:BFO_0000004 , obo:BFO_0000020 ;
    obo:IAO_0000115 "An entity that exists in virtue of the fact that there is at least one concrete bearer, and can migrate between bearers via copying." .

obo:IAO_0000030 a owl:Class ;
    rdfs:label "information content entity" ;
    rdfs:subClassOf obo:BFO_0000031 ;
    obo:IAO_0000115 "A generically dependent continuant that is about some entity or portion of reality." ;
    skos:scopeNote "Distinguished from physical paper sheets or storage drives, which are material bearers." .

obo:BFO_0000015 a owl:Class ;
    rdfs:label "process" ;
    rdfs:subClassOf obo:BFO_0000003 ;
    obo:IAO_0000115 "An occurrent that has temporal parts and always depends on some material entity." .

obo:BFO_0000035 a owl:Class ;
    rdfs:label "process boundary" ;
    rdfs:subClassOf obo:BFO_0000003 ;
    owl:disjointWith obo:BFO_0000015 ;
    obo:IAO_0000115 "A temporal part of a process that has no proper temporal parts (an instantaneous start, end, or threshold crossing)." .

obo:BFO_0000008 a owl:Class ;
    rdfs:label "temporal region" ;
    rdfs:subClassOf obo:BFO_0000003 ;
    owl:disjointWith obo:BFO_0000015 , obo:BFO_0000035 ;
    obo:IAO_0000115 "An occurrent over which processes can unfold." .

obo:BFO_0000011 a owl:Class ;
    rdfs:label "spatiotemporal region" ;
    rdfs:subClassOf obo:BFO_0000003 ;
    owl:disjointWith obo:BFO_0000015 , obo:BFO_0000035 , obo:BFO_0000008 ;
    obo:IAO_0000115 "An occurrent that is part of spacetime in which processes unfold." .

### =========================================================
### Core BFO / RO Object Properties
### =========================================================

ro:BFO_0000050 a owl:ObjectProperty , owl:TransitiveProperty ;
    rdfs:label "part of" ;
    owl:inverseOf ro:BFO_0000051 ;
    obo:IAO_0000115 "A transitive mereological relation holding between a part and the whole to which it belongs." .

ro:BFO_0000051 a owl:ObjectProperty , owl:TransitiveProperty ;
    rdfs:label "has part" ;
    obo:IAO_0000115 "The inverse of part of; holds between a whole and each of its parts." .

ro:RO_0000056 a owl:ObjectProperty ;
    rdfs:label "participates in" ;
    rdfs:domain obo:BFO_0000002 ;
    rdfs:range obo:BFO_0000015 ;
    owl:inverseOf ro:RO_0000057 ;
    obo:IAO_0000115 "A relation between a continuant and a process in which the continuant is somehow involved." .

ro:RO_0000057 a owl:ObjectProperty ;
    rdfs:label "has participant" ;
    rdfs:domain obo:BFO_0000015 ;
    rdfs:range obo:BFO_0000002 ;
    obo:IAO_0000115 "A relation between a process and a continuant that participates in that process." .

ro:RO_0000087 a owl:ObjectProperty ;
    rdfs:label "has role" ;
    rdfs:domain obo:BFO_0000004 ;
    rdfs:range obo:BFO_0000023 ;
    owl:inverseOf ro:RO_0000081 ;
    obo:IAO_0000115 "A relation between an independent continuant (the bearer) and a role inhering in it." .

ro:RO_0000081 a owl:ObjectProperty ;
    rdfs:label "role of" ;
    rdfs:domain obo:BFO_0000023 ;
    rdfs:range obo:BFO_0000004 ;
    obo:IAO_0000115 "A relation between a role and the independent continuant that bears it." .

ro:RO_0000086 a owl:ObjectProperty ;
    rdfs:label "has quality" ;
    rdfs:domain obo:BFO_0000004 ;
    rdfs:range obo:BFO_0000019 ;
    obo:IAO_0000115 "A relation between an independent continuant and a quality that specifically depends on it." .

ro:BFO_0000054 a owl:ObjectProperty ;
    rdfs:label "realized in" ;
    rdfs:domain obo:BFO_0000017 ;
    rdfs:range obo:BFO_0000015 ;
    obo:IAO_0000115 "A relation between a realizable entity and a process that executes or manifests it." .

ro:IAO_0000136 a owl:ObjectProperty ;
    rdfs:label "is about" ;
    rdfs:domain obo:IAO_0000030 ;
    rdfs:range obo:BFO_0000001 ;
    obo:IAO_0000115 "A primitive relation between an information content entity and the entity or entities it represents." .`;

export const bfo2020StarterSample: SampleOntologyDescriptor = {
  id: 'bfo-2020-starter',
  title: 'BFO 2020 Upper Ontology Starter',
  fileName: 'bfo-2020-starter.ttl',
  subtitle: 'Core ISO/IEC 21838-2 continuant/occurrent hierarchy with IAO definitions, disjointness axioms, and BFO/RO properties',
  turtle: BFO_2020_STARTER_TURTLE,
  defaultSelectedIri: 'http://purl.obolibrary.org/obo/BFO_0000023',
};
