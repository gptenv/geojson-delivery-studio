import {zipSync,strToU8} from 'fflate';
import {bytesToBase64,decodeLoafVisualShards} from './binary-formats.mjs';
import {buildVerifiedMediaCapsule} from './media-capsule.mjs';
const R=6371008.8,rad=Math.PI/180;
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
function features(doc){
 if(!doc||typeof doc!=='object')throw Error('GeoJSON object required');
 if(doc.type==='FeatureCollection'){if(!Array.isArray(doc.features)||doc.features.length>500)throw Error('Maximum 500 features');return doc.features}
 return [doc.type==='Feature'?doc:{type:'Feature',properties:{},geometry:doc}];
}
function area(ring){
 let a=0;for(let i=0;i<ring.length;i++){const p=ring[i],q=ring[(i+1)%ring.length];a+=p[0]*q[1]-q[0]*p[1]}return a/2;
}
function crosses(ring){return ring.some((p,i)=>i>0&&Math.abs(p[0]-ring[i-1][0])>180)}
function length(line){
 let d=0;for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],dy=(b[1]-a[1])*rad,dx=(b[0]-a[0])*rad;
 const h=Math.sin(dy/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dx/2)**2;d+=2*R*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))))}return d;
}
function spherical(ring){
 let sum=0;for(let i=0;i<ring.length-1;i++){const a=ring[i],b=ring[i+1];let dx=(b[0]-a[0])*rad;if(dx>Math.PI)dx-=2*Math.PI;if(dx< -Math.PI)dx+=2*Math.PI;sum+=dx*(2+Math.sin(a[1]*rad)+Math.sin(b[1]*rad))}return Math.abs(sum*R*R/2);
}
export function inspect(doc){
 const fs=features(doc),issues=[],records=[];let positions=0;
 const bounds=[Infinity,Infinity,-Infinity,-Infinity];
 for(const [i,f] of fs.entries()){
  const errors=[];let meters=0,squareMeters=0,valid=true;
  const issue=(type,path)=>{if(errors.length<100)errors.push({type,path});valid=false};
  function pos(p,path){
   if(!Array.isArray(p)||p.length<2||p.length>3||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90){issue('invalid_position',path);return false}
   if(++positions>20000)throw Error('Maximum 20,000 positions per document');
   bounds[0]=Math.min(bounds[0],p[0]);bounds[1]=Math.min(bounds[1],p[1]);bounds[2]=Math.max(bounds[2],p[0]);bounds[3]=Math.max(bounds[3],p[1]);return true;
  }
  function line(a,path,min,ring=false,outer=true){
   if(!Array.isArray(a)||a.length<min){issue('too_few_positions',path);return}
   let ok=true;for(let j=0;j<a.length;j++)ok=pos(a[j],path+'/'+j)&&ok;
   if(!ok)return;
   if(crosses(a))issue('antimeridian_review',path);
   if(ring){
    if(!same(a[0],a.at(-1)))issue('ring_not_closed',path);
    if(!crosses(a)){const signed=area(a);if(signed===0)issue('zero_area_ring',path);else if((signed>0)!==outer)issue('ring_winding',path);squareMeters+=(outer?1:-1)*spherical(a)}
   }else meters+=length(a);
  }
  function polygon(c,path){if(!Array.isArray(c)||!c.length){issue('empty_polygon',path);return}c.forEach((r,j)=>line(r,path+'/'+j,4,true,j===0))}
  function geom(g,path,depth){
   if(depth>10)throw Error('Geometry nesting exceeds limit');
   if(!g||typeof g!=='object'){issue('invalid_geometry',path);return}
   const c=g.coordinates;
   switch(g.type){
    case 'Point':pos(c,path);break;
    case 'MultiPoint':if(!Array.isArray(c))issue('invalid_coordinates',path);else c.forEach((p,j)=>pos(p,path+'/'+j));break;
    case 'LineString':line(c,path,2);break;
    case 'MultiLineString':if(!Array.isArray(c))issue('invalid_coordinates',path);else c.forEach((l,j)=>line(l,path+'/'+j,2));break;
    case 'Polygon':polygon(c,path);break;
    case 'MultiPolygon':if(!Array.isArray(c))issue('invalid_coordinates',path);else c.forEach((p,j)=>polygon(p,path+'/'+j));break;
    case 'GeometryCollection':if(!Array.isArray(g.geometries))issue('invalid_geometries',path);else g.geometries.forEach((v,j)=>geom(v,path+'/geometries/'+j,depth+1));break;
    default:issue('unknown_geometry',path);
   }
  }
  if(f?.type!=='Feature')issue('invalid_feature','/'+i);
  else if(f.geometry!==null)geom(f.geometry,'/features/'+i+'/geometry',0);
  records.push({index:i,id:f?.id??null,type:f?.geometry?.type??null,valid,meters,squareMeters:Math.max(0,squareMeters)});
  for(const e of errors)issues.push({feature:i,...e});
 }
 return {features:fs.length,positions,bbox:positions?bounds:null,records,issues,gate:issues.length?'review':'pass'};
}
function insideRing(point,ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j],cross=(point[0]-a[0])*(b[1]-a[1])-(point[1]-a[1])*(b[0]-a[0]);
  if(Math.abs(cross)<1e-12&&point[0]>=Math.min(a[0],b[0])&&point[0]<=Math.max(a[0],b[0])&&point[1]>=Math.min(a[1],b[1])&&point[1]<=Math.max(a[1],b[1]))return 'boundary';
  if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }return inside?'inside':'outside';
}
export function geofence(doc,points){
 const report=inspect(doc);if(report.issues.length)throw Error('Resolve geometry findings before geofence testing');
 if(!Array.isArray(points)||points.length>100)throw Error('Provide up to 100 points');
 const polys=[];
 for(const [i,f] of features(doc).entries()){
  const g=f.geometry;if(g?.type==='Polygon')polys.push({i,rings:g.coordinates});
  else if(g?.type==='MultiPolygon')for(const rings of g.coordinates)polys.push({i,rings});
  else throw Error('Geofences require Polygon or MultiPolygon features');
 }
 return points.map(p=>{
  if(!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90)throw Error('Invalid test point');
  const matches=[];
  for(const {i,rings} of polys){
   const outer=insideRing(p,rings[0]);if(outer==='outside')continue;
   const holes=rings.slice(1).map(r=>insideRing(p,r));
   if(outer==='boundary'||holes.includes('boundary'))matches.push({feature:i,relation:'boundary'});
   else if(!holes.includes('inside'))matches.push({feature:i,relation:'inside'});
  }return {point:p,matches};
 });
}
export function repair(doc){
 inspect(doc);
 const output=structuredClone(doc);let changes=0;
 function fix(g){
  if(!g)return;
  function polygon(rings){
   if(!Array.isArray(rings))return;
   for(const [i,r] of rings.entries()){
    if(!Array.isArray(r)||r.length<3||!r.every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite))||crosses(r))continue;
    if(!same(r[0],r.at(-1))){r.push([...r[0]]);changes++}
    if(r.length>=4&&area(r)!==0&&(area(r)>0)!==(i===0)){r.reverse();changes++}
   }
  }
  if(g.type==='Polygon')polygon(g.coordinates);
  if(g.type==='MultiPolygon')g.coordinates?.forEach(polygon);
  if(g.type==='GeometryCollection')g.geometries?.forEach(fix);
 }
 if(output.type==='FeatureCollection')output.features.forEach(f=>fix(f.geometry));
 else if(output.type==='Feature')fix(output.geometry);else fix(output);
 return {output,changes,report:inspect(output)};
}
export function review(input,limit=12){
 if(!Array.isArray(input?.documents)||!input.documents.length||input.documents.length>limit)throw Error('Provide 1 to '+limit+' documents');
 return {schema:'geojson-delivery-v1',documents:input.documents.map(d=>({name:String(d.name??'unnamed').slice(0,150),...inspect(d.geojson)}))};
}
const csv=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m).replace(/"/g,'""')+'"';
export async function pack(input,paid=false){
 const report=review(input,paid?12:1);
 const rows=[['document','features','positions','findings','gate'],...report.documents.map(d=>[d.name,d.features,d.positions,d.issues.length,d.gate])];
 const files={'report.json':strToU8(JSON.stringify(report,null,2)),'inventory.csv':strToU8(rows.map(r=>r.map(csv).join(',')).join('\r\n'))};
 if(input.repairRings===true){
  input.documents.forEach((d,i)=>{const fixed=repair(d.geojson);files['repaired/document-'+(i+1)+'.geojson']=strToU8(JSON.stringify(fixed.output))});
 }
 if(input.points!==undefined){
  files['geofences.json']=strToU8(JSON.stringify(input.documents.map(d=>({name:d.name,results:geofence(d.geojson,input.points)})),null,2));
 }
 return {report,zipBase64:bytesToBase64(zipSync(files))};
}
export async function exportEvidence(input){
 const report=review(input,1);
 return buildVerifiedMediaCapsule({title:'GeoJSON delivery review',format:input.format||'pngspeak',files:[{path:'report.json',dataBase64:bytesToBase64(strToU8(JSON.stringify(report)))}]});
}
export async function verifyCarrier(input){return decodeLoafVisualShards((input.shards||[]).map(dataBase64=>({dataBase64})),input.format)}
