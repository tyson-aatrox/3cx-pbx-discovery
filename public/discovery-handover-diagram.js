// Static, printable vector representation of the saved discovery canvas.
// No editing controls, personal email fields, scripts or external resources.
import {blockTypes,connectorGeometry,slot} from './live-flow-draft-model.js?v=discovery4.8.0';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const colours={departments:'#3b82f6',ivrs:'#8b5cf6',ringGroups:'#22c55e',pagingGroups:'#14b8a6',queues:'#f59e0b',users:'#6366f1',prompts:'#ec4899',hangup:'#ef4444',voicemail:'#64748b',external:'#64748b'};
const name=n=>n.label+(n.number&&n.kind!=='hangup'?' · '+n.number:'');
const short=(value,max)=>{const chars=Array.from(String(value));return chars.length>max?chars.slice(0,max-1).join('')+'…':chars.join('')};
function wrap(value,max=24,limit=2){
 let rest=Array.from(String(value).replace(/\s+/g,' ').trim()),lines=[];
 while(rest.length&&lines.length<limit){
  if(lines.length===limit-1){lines.push(short(rest.join(''),max));break}
  let end=Math.min(max,rest.length);
  if(end<rest.length){const space=rest.slice(0,end).lastIndexOf(' ');if(space>0)end=space}
  lines.push(rest.splice(0,end).join('').trim());while(rest[0]===' ')rest.shift();
 }
 return lines.length?lines:[''];
}
function routeText(n,edge){
 const label=slot(edge.label),option=label.startsWith('Key ')?n.row?.menuOptions?.find(o=>'Key '+o.digit===label):null;
 return option?label+' · '+option.label:edge.label;
}
export function renderHandoverDiagram(doc,{entryId='',index=0,includeRouteTable=true}={}){
 if(!doc.nodes.length)return '<p class="muted">No canvas components documented.</p>';
 const nodes=new Map(doc.nodes.map(n=>[n.id,n])),pairs=new Map();
 for(const edge of doc.edges){const key=JSON.stringify([edge.from,edge.to]);if(!pairs.has(key))pairs.set(key,[]);pairs.get(key).push(edge)}
 const edges=doc.edges.map((edge,i)=>{
  const a=nodes.get(edge.from),b=nodes.get(edge.to);if(!a||!b)return null;
  const parallel=pairs.get(JSON.stringify([edge.from,edge.to])),lane=parallel.indexOf(edge)-(parallel.length-1)/2;
  return {edge,...connectorGeometry(a,b,i,lane),label:routeText(a,edge)};
 }).filter(Boolean);
 const xs=[],ys=[];
 for(const n of doc.nodes){xs.push(n.x,n.x+n.w);ys.push(n.y-(n.id===entryId?24:0),n.y+n.h)}
 for(const g of edges){
  const coords=g.path.match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)?.map(Number)||[];
  for(let i=0;i<coords.length;i+=2){xs.push(coords[i]);ys.push(coords[i+1])}
  const half=short(g.label,44).length*3.8+8;xs.push(g.labelX-half,g.labelX+half);ys.push(g.labelY-14,g.labelY+6);
 }
 const left=Math.floor(Math.min(...xs)-24),top=Math.floor(Math.min(...ys)-24),width=Math.ceil(Math.max(...xs)-left+24),height=Math.ceil(Math.max(...ys)-top+24);
 const marker='handover-arrow-'+index;
 const paths=edges.map(g=>'<g class="handover-edge"><title>'+esc(g.label)+'</title><path d="'+esc(g.path)+'" fill="none" stroke="#64748b" stroke-width="1.8" stroke-linejoin="round" marker-end="url(#'+marker+')"/></g>').join('');
 const cards=doc.nodes.map(n=>{
  const lines=wrap(name(n)),c=colours[n.kind]||'#64748b',x=n.x,y=n.y;
  return '<g class="handover-node"><title>'+esc(name(n))+'</title>'+
   '<rect x="'+x+'" y="'+y+'" width="'+n.w+'" height="'+n.h+'" rx="7" fill="#ffffff" stroke="#cbd5e1"/>'+
   '<rect x="'+(x+1)+'" y="'+(y+6)+'" width="4" height="'+(n.h-12)+'" rx="2" fill="'+c+'"/>'+
   (n.id===entryId?'<text x="'+(x+n.w/2)+'" y="'+(y-10)+'" text-anchor="middle" font-size="11" font-weight="700" fill="#c2410c">ENTRY POINT</text>':'')+
   '<text x="'+(x+13)+'" y="'+(y+19)+'" font-size="10" fill="#475569">'+esc(blockTypes[n.kind]||n.kind)+'</text>'+
   '<text font-size="13" font-weight="600" fill="#172b46">'+lines.map((line,i)=>'<tspan x="'+(x+13)+'" y="'+(y+39+i*16)+'"'+(Array.from(line).length>18?' textLength="190" lengthAdjust="spacingAndGlyphs"':'')+'>'+esc(line)+'</tspan>').join('')+'</text></g>';
 }).join('');
 const labels=edges.map(g=>'<text class="handover-edge-label" x="'+g.labelX+'" y="'+g.labelY+'" text-anchor="middle" font-size="11" font-weight="500" fill="#475569" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke fill">'+esc(short(g.label,44))+'</text>').join('');
 return '<figure class="handover-flow-diagram"><div class="handover-diagram-scroll"><svg xmlns="http://www.w3.org/2000/svg" class="handover-diagram" role="img" aria-label="Saved call flow diagram" viewBox="'+[left,top,width,height].join(' ')+'" width="'+width+'" height="'+height+'" preserveAspectRatio="xMidYMid meet"><title>Saved call flow diagram</title><defs><marker id="'+marker+'" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7Z" fill="#64748b"/></marker></defs>'+paths+cards+labels+'</svg></div><figcaption>Saved canvas layout · '+doc.nodes.length+' components · '+edges.length+' routes.'+(includeRouteTable?' Full names and routes are listed below.':'')+'</figcaption></figure>';
}
