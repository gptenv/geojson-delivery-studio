import {pack,repair} from '../core.mjs';
const el=id=>document.getElementById(id);let result;
el('input').value=JSON.stringify({type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]]]},null,2);
async function run(fix){try{let geojson=JSON.parse(el('input').value),changes;if(fix){const r=repair(geojson);geojson=r.output;changes=r.changes;el('input').value=JSON.stringify(geojson,null,2)}
 result=await pack({documents:[{name:'local',geojson}]});el('output').textContent=JSON.stringify({changes,report:result.report},null,2);el('download').disabled=false}catch(e){el('output').textContent=e.message;el('download').disabled=true}}
el('preview').onclick=()=>run(false);el('repair').onclick=()=>run(true);
el('download').onclick=()=>{const bytes=Uint8Array.from(atob(result.zipBase64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));const a=document.createElement('a');a.href=url;a.download='geojson-review.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
