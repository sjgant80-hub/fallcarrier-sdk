// @ai-native-solutions/fallcarrier-sdk
// Sovereign mobile connectivity. Mesh-first messaging.
// Transports: WebRTC · LoRa (Meshtastic serial) · WebSocket relay.
// MIT · AI-Native Solutions

/**
 * FallCarrier — mesh-first message carrier.
 *
 * Works in browser (WebRTC + Web Serial for LoRa + WebSocket) or Node
 * (WebSocket relay only). Same event API either way.
 *
 * Events:
 *   'ready'         — { did }
 *   'peer'          — { did, transport, latency }
 *   'peer-drop'     — { did }
 *   'sent'          — { to, transport, path }
 *   'queued'        — { to, reason }
 *   'delivered'     — { to, id }
 *   'lora-paired'   — { name, channel }
 *   'lora-frame'    — { bytes, hex }
 *   'relay-open'    — { url }
 *   'relay-close'   — { url }
 *   'inbound'       — { from, payload, transport }
 */
export class FallCarrier extends EventTarget {
  constructor(opts = {}) {
    super();
    this.opts = opts;
    this.did = null;
    this.fallid = opts.fallid || { did: async () => 'did:fc:' + Math.random().toString(36).slice(2, 10) };
    this.falllink = opts.falllink || null;
    this.transports = new Set(opts.transports || ['webrtc', 'lora', 'websocket-relay']);
    this.peers = new Map();            // did -> { did, transport, latency, lastSeen }
    this.relays = [];                  // [{ url, status, ws }]
    this.loraDevices = [];             // [{ name, channel, port }]
    this.log = [];                     // [{ id, ts, to, status, transport, path, retries }]
    this.outbox = [];                  // queued messages awaiting a route
    this._connected = false;
  }

  /** Boot the carrier. Resolves once the DID is minted. */
  async connect() {
    this.did = await this.fallid.did();
    this._connected = true;

    // WebRTC via FallLink shim (if provided)
    if (this.transports.has('webrtc') && this.falllink) {
      this.falllink.on?.('peer', (p) => this._onPeer({ ...p, transport: 'webrtc' }));
      this.falllink.on?.('peer-drop', (p) => this._onPeerDrop(p.did));
      this.falllink.on?.('message', (m) => this._onInbound({ ...m, transport: 'webrtc' }));
      try { await this.falllink.start?.(); } catch (_) {}
    }

    // LoRa auto-probe (browser Web Serial)
    if (this.transports.has('lora')) this._probeLoRaSupport();

    this.dispatchEvent(new CustomEvent('ready', { detail: { did: this.did } }));
    return this.did;
  }

  /** Snapshot of transport health. */
  transportStatus() {
    const wrtc = [...this.peers.values()].filter((p) => p.transport === 'webrtc').length;
    const loraSupported = typeof navigator !== 'undefined' && !!navigator.serial;
    const openRelays = this.relays.filter((r) => r.status === 'open').length;
    return {
      webrtc: { peers: wrtc, enabled: this.transports.has('webrtc') },
      lora: { devices: this.loraDevices.length, supported: loraSupported, enabled: this.transports.has('lora') },
      relay: { total: this.relays.length, open: openRelays, enabled: this.transports.has('websocket-relay') }
    };
  }

  /** Reachable peers as a flat array. */
  getPeers() {
    return [...this.peers.values()];
  }

  /**
   * Plan a route to a DID without sending anything.
   * Returns { reachable, hops:[{to, transport, latency}], note? }.
   */
  getRoute(toDid) {
    if (!toDid) return { reachable: false, note: 'no destination' };

    // Direct peer?
    const direct = this.peers.get(toDid);
    if (direct) {
      return { reachable: true, hops: [{ to: toDid, transport: direct.transport, latency: direct.latency || 0 }] };
    }

    // Any relay open?
    const relay = this.relays.find((r) => r.status === 'open');
    if (relay) {
      return { reachable: true, hops: [{ to: toDid, transport: 'websocket-relay', latency: 120 }] };
    }

    // Any LoRa paired?
    if (this.loraDevices.length) {
      return { reachable: true, hops: [{ to: toDid, transport: 'lora', latency: 800 }] };
    }

    return { reachable: false, note: 'no route · no direct peer, no relay, no LoRa' };
  }

  /**
   * Send a message. Tries transports best-first.
   * Payloads: string or JSON-serialisable object.
   * If no route, message is queued and 'queued' event fires.
   */
  async send(toDid, payload) {
    const id = 'msg_' + Math.random().toString(36).slice(2, 10);
    const route = this.getRoute(toDid);
    const entry = {
      id,
      ts: Date.now(),
      to: toDid,
      payload,
      status: 'pending',
      transport: null,
      path: [],
      retries: 0
    };

    if (!route.reachable) {
      entry.status = 'queued';
      this.outbox.push(entry);
      this.log.push(entry);
      this.dispatchEvent(new CustomEvent('queued', { detail: { to: toDid, reason: route.note } }));
      return { id, status: 'queued', reason: route.note };
    }

    const hop = route.hops[0];
    entry.transport = hop.transport;
    entry.path = [this.did, toDid];

    try {
      if (hop.transport === 'webrtc' && this.falllink) {
        this.falllink.send?.(toDid, { id, from: this.did, payload });
      } else if (hop.transport === 'websocket-relay') {
        const relay = this.relays.find((r) => r.status === 'open');
        relay?.ws?.send?.(JSON.stringify({ type: 'msg', to: toDid, from: this.did, id, payload }));
      } else if (hop.transport === 'lora') {
        // Frame is minimal: [len][to-tail 8][payload utf8]
        const dev = this.loraDevices[0];
        if (dev?.port?.writable) {
          const w = dev.port.writable.getWriter();
          const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
          const buf = new TextEncoder().encode(`FC1|${toDid.slice(-8)}|${body}\n`);
          await w.write(buf);
          w.releaseLock();
        }
      }
      entry.status = 'sent';
      this.log.push(entry);
      this.dispatchEvent(new CustomEvent('sent', { detail: { to: toDid, transport: hop.transport, path: entry.path } }));
      return { id, status: 'sent', transport: hop.transport };
    } catch (e) {
      entry.status = 'queued';
      entry.retries = 1;
      this.outbox.push(entry);
      this.log.push(entry);
      this.dispatchEvent(new CustomEvent('queued', { detail: { to: toDid, reason: 'send failed · ' + e.message } }));
      return { id, status: 'queued', reason: e.message };
    }
  }

  /** Broadcast to every reachable peer. */
  async broadcast(payload) {
    const results = [];
    for (const p of this.peers.values()) {
      results.push(await this.send(p.did, payload));
    }
    return results;
  }

  /** Attempt to drain the outbox against current routes. */
  async flushOutbox() {
    const pending = this.outbox.splice(0);
    const results = [];
    for (const m of pending) {
      results.push(await this.send(m.to, m.payload));
    }
    return results;
  }

  // ─── LoRa (Meshtastic serial · v1: framing only) ──────────────────
  _probeLoRaSupport() {
    // No-op in Node. Browser reports capability via transportStatus().
  }

  /** Prompt for a Web Serial LoRa device and start reading frames. */
  async subscribeLoRa() {
    if (typeof navigator === 'undefined' || !navigator.serial) {
      throw new Error('Web Serial not supported in this environment');
    }
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    const dev = { name: 'Meshtastic', channel: 'LongFast', port };
    this.loraDevices.push(dev);
    this.dispatchEvent(new CustomEvent('lora-paired', { detail: { name: dev.name, channel: dev.channel } }));
    this._readLoRa(dev).catch(() => {});
    return dev;
  }

  async _readLoRa(dev) {
    const reader = dev.port.readable.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value?.length) {
          const hex = [...value.slice(0, 24)].map((b) => b.toString(16).padStart(2, '0')).join(' ');
          this.dispatchEvent(new CustomEvent('lora-frame', { detail: { bytes: value.length, hex } }));
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  // ─── WebSocket relay ──────────────────────────────────────────────
  /** Add and open a relay. Works in browser and Node (with global WebSocket). */
  connectRelay(url) {
    const WS = (typeof WebSocket !== 'undefined') ? WebSocket : null;
    if (!WS) throw new Error('No WebSocket implementation available');
    const entry = { url, status: 'connecting', ws: null };
    this.relays.push(entry);
    try {
      const ws = new WS(url);
      entry.ws = ws;
      ws.addEventListener?.('open', () => {
        entry.status = 'open';
        ws.send?.(JSON.stringify({ type: 'hello', did: this.did }));
        this.dispatchEvent(new CustomEvent('relay-open', { detail: { url } }));
        this.flushOutbox().catch(() => {});
      });
      ws.addEventListener?.('close', () => {
        entry.status = 'closed';
        this.dispatchEvent(new CustomEvent('relay-close', { detail: { url } }));
      });
      ws.addEventListener?.('error', () => { entry.status = 'error'; });
      ws.addEventListener?.('message', (ev) => {
        try {
          const m = JSON.parse(ev.data);
          if (m.type === 'msg') this._onInbound({ from: m.from, payload: m.payload, transport: 'websocket-relay' });
        } catch (_) {}
      });
    } catch (e) {
      entry.status = 'error';
    }
    return entry;
  }

  removeRelay(url) {
    const idx = this.relays.findIndex((r) => r.url === url);
    if (idx < 0) return false;
    try { this.relays[idx].ws?.close?.(); } catch (_) {}
    this.relays.splice(idx, 1);
    return true;
  }

  // ─── internals ────────────────────────────────────────────────────
  _onPeer(p) {
    this.peers.set(p.did, { did: p.did, transport: p.transport, latency: p.latency || 0, lastSeen: Date.now() });
    this.dispatchEvent(new CustomEvent('peer', { detail: p }));
    this.flushOutbox().catch(() => {});
  }

  _onPeerDrop(did) {
    if (this.peers.delete(did)) {
      this.dispatchEvent(new CustomEvent('peer-drop', { detail: { did } }));
    }
  }

  _onInbound({ from, payload, transport }) {
    this.dispatchEvent(new CustomEvent('inbound', { detail: { from, payload, transport } }));
  }
}

// Node-friendly minimal EventTarget polyfill piggyback (Node 18+ has it native).
export default FallCarrier;
