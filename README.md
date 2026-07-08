# @ai-native-solutions/fallcarrier-sdk

**Sovereign mobile connectivity.** Mesh-first messaging. Cell-optional.

Messages hop peer-to-peer over **WebRTC**, **LoRa** (Meshtastic), or **WebSocket relay** — whichever path is up. Works at festivals, in outages, off-grid.

MIT · runs in browsers and Node 18+.

## Install

```bash
npm install @ai-native-solutions/fallcarrier-sdk
```

## Quick start

```js
import { FallCarrier } from '@ai-native-solutions/fallcarrier-sdk';

const fc = new FallCarrier({
  transports: ['webrtc', 'lora', 'websocket-relay']
});

fc.addEventListener('ready',  e => console.log('DID', e.detail.did));
fc.addEventListener('peer',   e => console.log('peer', e.detail));
fc.addEventListener('sent',   e => console.log('sent', e.detail));
fc.addEventListener('queued', e => console.log('queued', e.detail));

await fc.connect();
fc.connectRelay('wss://relay.example.org');

await fc.send('did:fc:atrium9k', { text: 'hello mesh' });
```

## API

| Method | Purpose |
|---|---|
| `connect()` | Boot the carrier · mint DID · start WebRTC/LoRa/relay. |
| `send(toDid, payload)` | Send a message · queues if unreachable. |
| `broadcast(payload)` | Fan-out to every reachable peer. |
| `getRoute(toDid)` | Trace the route without sending. |
| `getPeers()` | Array of reachable peers. |
| `transportStatus()` | Health of each transport. |
| `connectRelay(url)` | Add a WebSocket relay fallback. |
| `removeRelay(url)` | Drop a relay. |
| `subscribeLoRa()` | Pair a Web Serial LoRa device (browser). |
| `flushOutbox()` | Retry queued messages. |

## Events

`ready`, `peer`, `peer-drop`, `sent`, `queued`, `delivered`, `lora-paired`, `lora-frame`, `relay-open`, `relay-close`, `inbound`.

## Playground

[sjgant80-hub.github.io/fallcarrier-sdk](https://sjgant80-hub.github.io/fallcarrier-sdk/)

## Companions

- **fallcarrier-mcp** — stdio MCP server. `claude mcp add fallcarrier -- npx @ai-native-solutions/fallcarrier-mcp`
- **fallcarrier-api** — HTTP wrapper (Express). Docker included.

## License

MIT · AI-Native Solutions
