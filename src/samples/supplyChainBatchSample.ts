import type { SampleOntologyDescriptor } from './types.js';

export const SUPPLY_CHAIN_BATCH_TURTLE = `@prefix : <http://leurn.co/ontologies/supply-chain-batch#> .
@prefix obo: <http://purl.obolibrary.org/obo/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<http://leurn.co/ontologies/supply-chain-batch> a owl:Ontology ;
    rdfs:label "Cold-Chain Supply Batch Reference Ontology" ;
    rdfs:comment "Synthetic OWL 2 ontology cleanly separating material entities, qualities/roles, processes, and information records." .

obo:IAO_0000115 a owl:AnnotationProperty ;
    rdfs:label "definition" .

### =========================================================
### BFO 2020 Upper Anchors
### =========================================================

obo:BFO_0000001 a owl:Class ; rdfs:label "entity" .
obo:BFO_0000002 a owl:Class ; rdfs:label "continuant" ; rdfs:subClassOf obo:BFO_0000001 .
obo:BFO_0000003 a owl:Class ; rdfs:label "occurrent" ; rdfs:subClassOf obo:BFO_0000001 ;
    owl:disjointWith obo:BFO_0000002 .
obo:BFO_0000040 a owl:Class ; rdfs:label "material entity" ; rdfs:subClassOf obo:BFO_0000002 .
obo:BFO_0000019 a owl:Class ; rdfs:label "quality" ; rdfs:subClassOf obo:BFO_0000002 .
obo:BFO_0000023 a owl:Class ; rdfs:label "role" ; rdfs:subClassOf obo:BFO_0000002 ;
    owl:disjointWith obo:BFO_0000019 .
obo:BFO_0000031 a owl:Class ; rdfs:label "generically dependent continuant" ; rdfs:subClassOf obo:BFO_0000002 .
obo:IAO_0000030 a owl:Class ; rdfs:label "information content entity" ; rdfs:subClassOf obo:BFO_0000031 .
obo:BFO_0000015 a owl:Class ; rdfs:label "process" ; rdfs:subClassOf obo:BFO_0000003 .

### =========================================================
### Material Entities
### =========================================================

:ManufacturedLot a owl:Class ;
    rdfs:label "Manufactured Lot" ;
    rdfs:subClassOf obo:BFO_0000040 ;
    obo:IAO_0000115 "A material entity consisting of a uniform quantity of finished goods produced during one compounding run." ;
    skos:scopeNote "Physical product mass; distinct from the Batch Manufacturing Record that documents it." .

:WarehousePallet a owl:Class ;
    rdfs:label "Warehouse Pallet" ;
    rdfs:subClassOf obo:BFO_0000040 ;
    owl:disjointWith :ManufacturedLot ;
    obo:IAO_0000115 "A material handling platform carrying one or more sealed manufactured lots through storage and transit." .

:ThermalSensor a owl:Class ;
    rdfs:label "Thermal Sensor" ;
    rdfs:subClassOf obo:BFO_0000040 ;
    owl:disjointWith :ManufacturedLot , :WarehousePallet ;
    obo:IAO_0000115 "An electronic device mounted with a pallet or facility to measure ambient or core temperature over time." .

:ColdStorageFacility a owl:Class ;
    rdfs:label "Cold Storage Facility" ;
    rdfs:subClassOf obo:BFO_0000040 ;
    owl:disjointWith :ManufacturedLot , :WarehousePallet , :ThermalSensor ;
    obo:IAO_0000115 "A climate-controlled building equipped to preserve temperature-sensitive lots within target bounds." .

### =========================================================
### Qualities & Roles
### =========================================================

:CoreTemperatureQuality a owl:Class ;
    rdfs:label "Core Temperature Quality" ;
    rdfs:subClassOf obo:BFO_0000019 ;
    obo:IAO_0000115 "A quality inhering in a manufactured lot representing the thermal state inside its primary containment." .

:CustodianRole a owl:Class ;
    rdfs:label "Custodian Role" ;
    rdfs:subClassOf obo:BFO_0000023 ;
    obo:IAO_0000115 "A role borne by a facility or carrier responsible for preserving environmental integrity during storage or transit." .

### =========================================================
### Processes
### =========================================================

:CompoundingRun a owl:Class ;
    rdfs:label "Compounding Run" ;
    rdfs:subClassOf obo:BFO_0000015 ;
    obo:IAO_0000115 "A manufacturing process that transforms raw inputs into a single homogeneous manufactured lot." .

:RefrigeratedTransitLeg a owl:Class ;
    rdfs:label "Refrigerated Transit Leg" ;
    rdfs:subClassOf obo:BFO_0000015 ;
    owl:disjointWith :CompoundingRun ;
    obo:IAO_0000115 "A transport process moving a palletized lot between facilities under active refrigeration." .

:ThermalExcursionCheck a owl:Class ;
    rdfs:label "Thermal Excursion Check" ;
    rdfs:subClassOf obo:BFO_0000015 ;
    owl:disjointWith :CompoundingRun , :RefrigeratedTransitLeg ;
    obo:IAO_0000115 "A quality verification process assessing whether telemetry readings remained within permitted temperature limits." .

### =========================================================
### Information Content Entities
### =========================================================

:BatchManufacturingRecord a owl:Class ;
    rdfs:label "Batch Manufacturing Record" ;
    rdfs:subClassOf obo:IAO_0000030 ;
    obo:IAO_0000115 "An information content entity documenting the execution parameters and output lot of a compounding run." .

:CertificateOfConformance a owl:Class ;
    rdfs:label "Certificate of Conformance" ;
    rdfs:subClassOf obo:IAO_0000030 ;
    owl:disjointWith :BatchManufacturingRecord ;
    obo:IAO_0000115 "An information content entity attesting that a manufactured lot satisfied all release specifications." .

:TelemetryLog a owl:Class ;
    rdfs:label "Telemetry Log" ;
    rdfs:subClassOf obo:IAO_0000030 ;
    owl:disjointWith :BatchManufacturingRecord , :CertificateOfConformance ;
    obo:IAO_0000115 "A time-indexed information content entity generated by a thermal sensor recording measured temperatures." .

### =========================================================
### Properties
### =========================================================

:producedBy a owl:ObjectProperty ;
    rdfs:label "produced by" ;
    rdfs:domain :ManufacturedLot ;
    rdfs:range :CompoundingRun .

:hasQuality a owl:ObjectProperty ;
    rdfs:label "has quality" ;
    rdfs:domain obo:BFO_0000040 ;
    rdfs:range obo:BFO_0000019 .

:recordsLot a owl:ObjectProperty ;
    rdfs:label "records lot" ;
    rdfs:domain obo:IAO_0000030 ;
    rdfs:range :ManufacturedLot .

:certifiedBy a owl:ObjectProperty ;
    rdfs:label "certified by" ;
    rdfs:domain :ManufacturedLot ;
    rdfs:range :CertificateOfConformance .

:monitors a owl:ObjectProperty ;
    rdfs:label "monitors" ;
    rdfs:domain :ThermalSensor ;
    rdfs:range :ManufacturedLot .

:lotCode a owl:DatatypeProperty ;
    rdfs:label "lot code" ;
    rdfs:domain :ManufacturedLot ;
    rdfs:range xsd:string .

:targetTempCelsius a owl:DatatypeProperty ;
    rdfs:label "target temperature (C)" ;
    rdfs:domain :CoreTemperatureQuality ;
    rdfs:range xsd:decimal .

### =========================================================
### Defined Classes (EquivalentClasses)
### =========================================================

:ReleasedLot a owl:Class ;
    rdfs:label "Released Lot" ;
    rdfs:subClassOf :ManufacturedLot ;
    obo:IAO_0000115 "A manufactured lot that was produced by a compounding run and is certified by an issued certificate of conformance." ;
    owl:equivalentClass [
        a owl:Class ;
        owl:intersectionOf (
            :ManufacturedLot
            [ a owl:Restriction ; owl:onProperty :producedBy ; owl:someValuesFrom :CompoundingRun ]
            [ a owl:Restriction ; owl:onProperty :certifiedBy ; owl:someValuesFrom :CertificateOfConformance ]
        )
    ] .

:MonitoredLot a owl:Class ;
    rdfs:label "Monitored Lot" ;
    rdfs:subClassOf :ManufacturedLot ;
    obo:IAO_0000115 "A manufactured lot carrying a core temperature quality tracked during cold-chain handling." ;
    owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :ManufacturedLot [ a owl:Restriction ; owl:onProperty :hasQuality ; owl:someValuesFrom :CoreTemperatureQuality ] ) ] .

### =========================================================
### Synthetic Individuals
### =========================================================

:Run_2026_11 a owl:NamedIndividual , :CompoundingRun ;
    rdfs:label "Compounding Run 2026-11" .

:Temp_SC_108 a owl:NamedIndividual , :CoreTemperatureQuality ;
    rdfs:label "Core Temp Quality (SC-108)" ;
    :targetTempCelsius "4.0"^^xsd:decimal .

:Lot_SC_108 a owl:NamedIndividual , :ManufacturedLot ;
    rdfs:label "Lot SC-108" ;
    :lotCode "SC-108" ;
    :producedBy :Run_2026_11 ;
    :certifiedBy :CoC_108 ;
    :hasQuality :Temp_SC_108 .

:CoC_108 a owl:NamedIndividual , :CertificateOfConformance ;
    rdfs:label "Certificate of Conformance 108" ;
    :recordsLot :Lot_SC_108 ;
    rdfs:comment "Synthetic release certificate for Lot SC-108." .

:BMR_108 a owl:NamedIndividual , :BatchManufacturingRecord ;
    rdfs:label "BMR 108" ;
    :recordsLot :Lot_SC_108 ;
    rdfs:comment "Synthetic batch manufacturing record for Lot SC-108." .`;

export const supplyChainBatchSample: SampleOntologyDescriptor = {
  id: 'supply-chain-batch',
  title: 'Cold-Chain Supply Batch',
  fileName: 'supply-chain-batch.ttl',
  subtitle: 'Synthetic OWL 2 example separating material entities, roles/qualities, processes, and information records',
  turtle: SUPPLY_CHAIN_BATCH_TURTLE,
  defaultSelectedIri: 'http://leurn.co/ontologies/supply-chain-batch#ReleasedLot',
};
