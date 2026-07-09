// fallcarrier SDK · sovereign single-file library · MIT · AI-Native Solutions
// Extracted from fallcarrier/index.html · 7429 bytes of source logic
// Public-safe: no primes/glyphs/dyad references

import { FallCarrier } from './fallcarrier.js';
// stub falllink shim — replace with real https://sjgant80-hub.github.io/falllink/falllink.js when peers exist
const stubLink = {
  _peers: new Map(),
  _handlers: {},
  on(ev, fn){ (this._handlers[ev] = this._handlers[ev]||[]).push(fn); },
  async start(){
    // seed with synthetic demo peers for the graph to render
    setTimeout(() => {
      const demo = ['did:fc:atrium9k','did:fc:woodside','did:fc:seaboard'];
      for(const did of demo){
        (this._handlers.peer||[]).forEach(fn => fn({did, latency: 30 + Math.random()*80}));
      }
    }, 800);
  },
  send(to, msg){ /* would send via RTCDataChannel */ },
  broadcast(msg){ /* fanout */ }
};
const fc = new FallCarrier({
  fallid: { did: async () => 'did:fc:' + Math.random().toString(36).slice(2,10) },
  falllink: stubLink,
  transports: ['webrtc','lora','websocket-relay']
});
fc.addEventListener('ready', e => {
  $('#did').textContent = e.detail.did;
  render();
});
fc.addEventListener('peer', () => render());
fc.addEventListener('sent', () => renderLog());
fc.addEventListener('queued', () => renderLog());
fc.addEventListener('lora-paired', e => {
  $('#s-lora').textContent = e.detail.name + ' · ' + e.detail.channel;
  render();
});
fc.addEventListener('lora-frame', e => {
  addLog({top:'LoRa RX', stat:'rx', bytes:e.detail.bytes, hex:e.detail.hex});
});
fc.addEventListener('relay-open', () => render());
fc.addEventListener('relay-close', () => render());
fc.connect();
function render(){
  const s = fc.transportStatus();
  // dots
  $('#d-wrtc').className = 'dot ' + (s.webrtc.peers > 0 ? 'on' : 'off');
  $('#s-wrtc').textContent = s.webrtc.peers + ' peer' + (s.webrtc.peers===1?'':'s');
  if(s.lora.devices > 0){ $('#d-lora').className = 'dot on'; }
  else if(s.lora.supported){ $('#d-lora').className = 'dot warn'; $('#s-lora').textContent = 'ready to pair'; }
  else { $('#d-lora').className = 'dot off'; $('#s-lora').textContent = 'unsupported'; }
  $('#d-relay').className = 'dot ' + (s.relay.open > 0 ? 'on' : 'off');
  $('#s-relay').textContent = s.relay.total + ' configured · ' + s.relay.open + ' open';
  drawMesh();
  drawPeers();
  drawRelays();
}
function drawMesh(){
  const svg = $('#mesh');
  const peers = fc.getPeers();
  const W = 800, H = 340;
  svg.innerHTML = '';
  const cx = W/2, cy = H/2;
  // self node
  const self = mk('circle', {cx, cy, r:22, fill:'#7a9c7e'});
  svg.appendChild(self);
  const selfLabel = mk('text', {x:cx, y:cy+4, 'text-anchor':'middle', fill:'#1a1a1e', 'font-family':'JetBrains Mono, monospace', 'font-size':11, 'font-weight':700});
  selfLabel.textContent = 'YOU';
  svg.appendChild(selfLabel);
  if(!peers.length){
    const t = mk('text', {x:cx, y:cy+56, 'text-anchor':'middle', fill:'#6b6660', 'font-family':'JetBrains Mono, monospace', 'font-size':11});
    t.textContent = 'awaiting peers…';
    svg.appendChild(t);
    return;
  }
  const R = Math.min(W,H) * 0.32;
  peers.forEach((p, i) => {
    const a = (i / peers.length) * Math.PI * 2 - Math.PI/2;
    const px = cx + Math.cos(a) * R;
    const py = cy + Math.sin(a) * R;
    const color = p.transport === 'webrtc' ? '#7a9c7e' : p.transport === 'lora' ? '#d4a052' : '#d67a5a';
    const edge = mk('line', {x1:cx, y1:cy, x2:px, y2:py, stroke:color, 'stroke-width':2, 'stroke-opacity':0.55});
    svg.appendChild(edge);
    const node = mk('circle', {cx:px, cy:py, r:16, fill:'#2a2a30', stroke:color, 'stroke-width':2});
    svg.appendChild(node);
    const nl = mk('text', {x:px, y:py+4, 'text-anchor':'middle', fill:'#e8e4db', 'font-family':'JetBrains Mono, monospace', 'font-size':9});
    nl.textContent = p.did.slice(-6);
    svg.appendChild(nl);
    const lat = mk('text', {x:px, y:py+30, 'text-anchor':'middle', fill:'#928d80', 'font-family':'JetBrains Mono, monospace', 'font-size':9});
    lat.textContent = (p.latency||0) + 'ms · ' + p.transport;
    svg.appendChild(lat);
  });
}
function mk(t, attrs){
  const el = document.createElementNS('http://www.w3.org/2000/svg', t);
  for(const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}
function drawPeers(){
  const list = fc.getPeers();
  const el = $('#peers');
  if(!list.length){ el.innerHTML = '<div style="color:var(--dim);font-family:var(--mono);font-size:11px;padding:20px 0;text-align:center">no peers yet</div>'; return; }
  el.innerHTML = list.map(p =>
    `<div class="peer"><span class="did">${p.did.slice(0,20)}${p.did.length>20?'…':''}</span><span class="tp">${p.transport} · ${p.latency||0}ms</span></div>`
  ).join('');
}
function drawRelays(){
  const el = $('#relay-list');
  if(!fc.relays.length){ el.innerHTML = ''; return; }
  el.innerHTML = fc.relays.map(r =>
    `<div class="relay-item"><span class="u" title="${r.url}">${r.url}</span><span class="x" data-url="${r.url}">${r.status} · ✕</span></div>`
  ).join('');
  el.querySelectorAll('.x').forEach(x => x.addEventListener('click', () => { fc.removeRelay(x.dataset.url); render(); }));
}
function renderLog(){
  const el = $('#log');
  if(!fc.log.length){ return; }
  el.innerHTML = fc.log.slice(-30).reverse().map(entry => {
    const t = new Date(entry.ts).toLocaleTimeString();
    const stat = entry.status === 'sent' ? 'stat' : entry.status === 'queued' ? 'stat q' : 'stat d';
    return `<div class="log-item">
      <div class="top"><span>→ ${(entry.to||'').slice(0,24)}</span><span class="${stat}">${entry.status}${entry.transport?' · '+entry.transport:''}</span></div>
      <div>${t}${entry.retries?' · retry '+entry.retries:''}</div>
      ${entry.path && entry.path.length ? `<div class="path">path · ${entry.path.map(p=>p.slice(-6)).join(' → ')}</div>` : ''}
    </div>`;
  }).join('');
}
function addLog(o){
  const el = $('#log');
  const div = document.createElement('div');
  div.className = 'log-item';
  div.innerHTML = `<div class="top"><span>${o.top}</span><span class="stat">${o.bytes}B</span></div><div class="path">${o.hex||''}</div>`;
  if(el.firstChild && el.firstChild.style && el.firstChild.style.textAlign) el.innerHTML = '';
  el.insertBefore(div, el.firstChild);
}
$('#pair-lora').addEventListener('click', async () => {
  try {
    await fc.subscribeLoRa();
  } catch(e){
    alert('LoRa pair failed · ' + e.message);
  }
});
$('#send').addEventListener('click', async () => {
  const to = $('#to-did').value.trim();
  const p = $('#payload').value.trim();
  if(!to || !p){ alert('need To DID and payload'); return; }
  let payload = p;
  try { payload = JSON.parse(p); } catch(e){}
  await fc.send(to, payload);
  renderLog();
});
$('#trace').addEventListener('click', () => {
  const to = $('#to-did').value.trim();
  if(!to){ alert('enter a To DID'); return; }
  const r = fc.getRoute(to);
  const box = $('#route');
  box.className = 'route-box on';
  if(!r.reachable){
    box.innerHTML = `<span class="miss">✗</span> ${r.note}`;
  } else {
    box.innerHTML = r.hops.map(h => `<span class="hop">→</span> ${h.to.slice(-8)} <span style="color:var(--muted)">via ${h.transport} · ${h.latency}ms</span>`).join('<br>');
  }
});
$('#add-relay').addEventListener('click', () => {
  const u = $('#relay-url').value.trim();
  if(!u) return;
  fc.connectRelay(u);
  $('#relay-url').value = '';
  render();
});
// periodic refresh
setInterval(render, 3000);
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').catch(()=>{});
}

// Named exports for the primary API surface
export { drawMesh };
export { mk };
export { drawPeers };
export { drawRelays };
export { renderLog };
export { addLog };

export { W };
export { R };
