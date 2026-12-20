import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,geofence,repair,review,pack} from './core.mjs';
import worker from './worker.mjs';
const polygon={type:'Polygon',coordinates:[[[0,0],[2,0],[2,2],[0,2],[0,0]],[[.5,.5],[.5,1],[1,1],[1,.5],[.5,.5]]]};
test('polygon area and containment including holes and boundary',()=>{const r=inspect(polygon);assert.equal(r.gate,'pass');assert.ok(r.records[0].squareMeters>0);const p=geofence(polygon,[[1.5,1.5],[.75,.75],[0,0],[3,3]]);assert.equal(p[0].matches[0].relation,'inside');assert.equal(p[1].matches.length,0);assert.equal(p[2].matches[0].relation,'boundary');assert.equal(p[3].matches.length,0)});
test('repair closes and rewinds without mutating input',()=>{const p={type:'Polygon',coordinates:[[[0,0],[0,1],[1,1],[1,0]]]};assert.equal(inspect(p).gate,'review');const r=repair(p);assert.equal(r.report.gate,'pass');assert.equal(r.changes,2);assert.equal(p.coordinates[0].length,4)});
test('invalid coordinates and antimeridian require review',()=>{assert.equal(inspect({type:'Point',coordinates:[200,1]}).gate,'review');assert.throws(()=>geofence({type:'Polygon',coordinates:[[[179,0],[-179,0],[-179,1],[179,0]]]},[[180,0]]))});
test('batch and paid challenge',async()=>{const input={documents:[{name:'region',geojson:polygon}]};assert.ok((await pack(input)).zipBase64);assert.throws(()=>review({documents:[]}));const req=p=>new Request('https://example.org'+p,{method:'POST',body:JSON.stringify(input)});assert.equal((await worker.fetch(req('/v1/preview'))).status,200);const r=await worker.fetch(req('/v1/pack'));assert.equal(r.status,402);assert.equal((await r.json()).accepts[0].amount,'30000000')});
test('optional ZIP contains repaired GeoJSON and geofence results',async()=>{
 const {unzipSync,strFromU8}=await import('fflate');
 const r=await pack({documents:[{name:'region',geojson:polygon}],repairRings:true,points:[[1.5,1.5]]});
 const files=unzipSync(Uint8Array.from(atob(r.zipBase64),c=>c.charCodeAt(0)));
 assert.ok(files['repaired/document-1.geojson']);
 assert.equal(JSON.parse(strFromU8(files['geofences.json']))[0].results[0].matches[0].relation,'inside');
});
