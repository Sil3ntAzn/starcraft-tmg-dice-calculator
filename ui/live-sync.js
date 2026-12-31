/**
 * StarCraft TMG — Zero-Backend Real-Time Phone-to-Phone Match Sync
 * Syncs live Scoreboard, Supply Pool, Mission Markers, Chess Clocks, AND
 * Hidden Simultaneous 2-List Roster Reveal (with Automatic StarCraft TMG Priority:
 * Lowest Vespene Gas -> Lowest Minerals -> 2D6 Roll-Off):
 *  - Layer 0: BroadcastChannel (instant same-device dual-tab sync)
 *  - Layer 1: Pure-JS MQTT 3.1.1 over WSS (EMQX -> HiveMQ failover)
 *  - Layer 2: Port-443 ntfy.sh HTTPS/SSE firewall-safe fallback
 *  - Layer 3: Compact Offline QR Snapshot Codec (?v=scoreboard&sbs=...)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SCTMG_LIVE_SYNC = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const MQTT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];

  function randomBytes(len) {
    const out = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(out);
    else for (let i = 0; i < len; i++) out[i] = Math.floor(Math.random() * 256);
    return out;
  }

  function generateRoomCode() {
    const b = randomBytes(6);
    let raw = '';
    for (let i = 0; i < 6; i++) raw += ALPHABET[b[i] % ALPHABET.length];
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  }

  function normalizeRoomCode(input) {
    let s = String(input || '').trim();
    const m = s.match(/[?&]room=([A-Za-z0-9_-]+)/i);
    if (m && m[1]) s = m[1];
    const clean = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4 || clean.length > 16) return '';
    return clean.length === 6 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
  }

  function fnv1a32(str, seed) {
    let h = (seed >>> 0) || 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).padStart(7, '0');
  }

  function deriveTopic(roomCode) {
    const norm = normalizeRoomCode(roomCode);
    const compact = norm.replace(/-/g, '');
    const h1 = fnv1a32(`sctmg-sync-v1::${compact}`, 0x811c9dc5);
    const h2 = fnv1a32(`koprulu-salt::${compact}`, 0x9e3779b1);
    const hash = `${h1}${h2}`;
    return {
      roomCode: norm,
      hash,
      mqttTopic: `sctmg/sb/${hash}`,
      ntfyTopic: `sctmg_sb_${hash}`,
      bcName: `sctmg-sb-${compact}`,
    };
  }

  function utf8Enc(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(s || ''));
    const esc = unescape(encodeURIComponent(String(s || '')));
    const a = new Uint8Array(esc.length);
    for (let i = 0; i < esc.length; i++) a[i] = esc.charCodeAt(i) & 0xff;
    return a;
  }

  function utf8Dec(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  function mqttStr(s) {
    const b = utf8Enc(s);
    const out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }

  function mqttRemLen(len) {
    const out = [];
    let x = len;
    do {
      let d = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) d |= 0x80;
      out.push(d);
    } while (x > 0);
    return new Uint8Array(out);
  }

  function concatU8(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }

  function mqttConnectPkt(clientId) {
    const body = concatU8([mqttStr('MQTT'), new Uint8Array([0x04, 0x02, 0x00, 45]), mqttStr(clientId)]);
    return concatU8([new Uint8Array([0x10]), mqttRemLen(body.length), body]);
  }

  function mqttSubPkt(pid, topic) {
    const body = concatU8([new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), mqttStr(topic), new Uint8Array([0x00])]);
    return concatU8([new Uint8Array([0x82]), mqttRemLen(body.length), body]);
  }

  function mqttPubPkt(topic, payload) {
    const body = concatU8([mqttStr(topic), utf8Enc(payload)]);
    return concatU8([new Uint8Array([0x30]), mqttRemLen(body.length), body]);
  }

  function mqttDecode(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf || 0);
    const packets = [];
    let off = 0;
    while (off + 2 <= u.length) {
      const hdr = u[off];
      const type = (hdr >> 4) & 0x0f;
      let idx = off + 1;
      let mult = 1;
      let rem = 0;
      let ok = false;
      while (idx < u.length) {
        const b = u[idx++];
        rem += (b & 0x7f) * mult;
        if ((b & 0x80) === 0) { ok = true; break; }
        mult *= 128;
        if (mult > 2097152) return { packets, remainder: new Uint8Array(0) };
      }
      if (!ok || idx + rem > u.length) break;
      const body = u.subarray(idx, idx + rem);
      if (type === 3 && body.length >= 2) {
        const tLen = (body[0] << 8) | body[1];
        const qos = (hdr >> 1) & 3;
        const pStart = 2 + tLen + (qos > 0 ? 2 : 0);
        if (2 + tLen <= body.length && pStart <= body.length) {
          const topic = utf8Dec(body.subarray(2, 2 + tLen));
          const payload = utf8Dec(body.subarray(pStart));
          packets.push({ type, topic, payload });
        }
      } else {
        packets.push({ type });
      }
      off = idx + rem;
    }
    return { packets, remainder: u.subarray(off) };
  }

  /**
   * StarCraft TMG Organised Play Priority Resolver:
   * 1. Lowest Vespene Gas spent
   * 2. Lowest Minerals spent
   * 3. Roll-Off required
   */
  function resolvePriority(p1Meta, p2Meta) {
    const g1 = Number(p1Meta && p1Meta.gas) || 0;
    const g2 = Number(p2Meta && p2Meta.gas) || 0;
    if (g1 !== g2) {
      return { winner: g1 < g2 ? 'P1' : 'P2', reason: `Lower Vespene Gas (${Math.min(g1, g2)} vs ${Math.max(g1, g2)})` };
    }
    const m1 = Number(p1Meta && p1Meta.minerals) || 0;
    const m2 = Number(p2Meta && p2Meta.minerals) || 0;
    if (m1 !== m2) {
      return { winner: m1 < m2 ? 'P1' : 'P2', reason: `Tied Gas (${g1}); Lower Minerals (${Math.min(m1, m2)} vs ${Math.max(m1, m2)})` };
    }
    return { winner: 'ROLLOFF', reason: `Exact tie (${g1} Gas, ${m1} Minerals) — Roll-Off (2D6)!` };
  }

  function encodeSnapshot(stateObj) {
    try {
      return btoa(unescape(encodeURIComponent(JSON.stringify(stateObj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch { return ''; }
  }

  function decodeSnapshot(str) {
    try {
      const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch { return null; }
  }

  function createSession(roomCode, opts) {
    const o = opts || {};
    const topicInfo = deriveTopic(roomCode || generateRoomCode());
    const clientId = 'sc-' + Math.random().toString(36).slice(2, 10);
    let bc = null;
    let closed = false;
    let status;
    const relays = MQTT_BROKERS.map((url) => ({ url, socket: null, ready: false, retry: null, lastInbound: 0 }));
    const inactive = (relay) => Date.now() - relay.lastInbound > 55000;
    const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
    const updateStatus = () => {
      const next = closed ? 'disconnected' : isOffline() ? 'offline'
        : relays.some((relay) => relay.ready) ? 'connected'
          : typeof WebSocket === 'undefined' ? 'local' : 'reconnecting';
      if (next === status) return;
      status = next;
      o.onStatus?.({ status, roomCode: topicInfo.roomCode });
    };

    const handleInbound = (raw) => {
      try {
        const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (closed || !msg || msg.sender === clientId) return;
        if (o.onState) o.onState(msg);
      } catch { /* ignore */ }
    };

    // Layer 0: BroadcastChannel
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(topicInfo.bcName);
        bc.onmessage = (ev) => handleInbound(ev.data);
      } catch { /* ignore */ }
    }

    // Keep both relay paths available so a reconnecting viewer never ends up on a
    // different broker from its scorekeeper. The room protocol deduplicates snapshots.
    function retryRelay(relay) {
      if (closed || isOffline()) return;
      clearTimeout(relay.retry);
      relay.retry = setTimeout(() => {
        relay.retry = null;
        connectRelay(relay);
      }, 2500);
    }

    function sendControl(relay, packet) {
      try { relay.socket.send(packet); } catch {
        closeRelay(relay);
        updateStatus();
        retryRelay(relay);
      }
    }

    function connectRelay(relay) {
      if (closed || isOffline() || relay.socket || typeof WebSocket === 'undefined') return;
      try {
        const socket = new WebSocket(relay.url, ['mqtt']);
        relay.socket = socket;
        relay.lastInbound = Date.now();
        let rxBuf = new Uint8Array(0);
        socket.binaryType = 'arraybuffer';
        socket.onopen = () => {
          if (relay.socket === socket) sendControl(relay, mqttConnectPkt(clientId));
        };
        socket.onmessage = (ev) => {
          if (closed || relay.socket !== socket) return;
          relay.lastInbound = Date.now();
          const chunk = new Uint8Array(ev.data);
          rxBuf = concatU8([rxBuf, chunk]);
          const dec = mqttDecode(rxBuf);
          rxBuf = dec.remainder;
          for (const pkt of dec.packets) {
            if (pkt.type === 2) {
              // CONNACK -> subscribe
              sendControl(relay, mqttSubPkt(1, topicInfo.mqttTopic));
            } else if (pkt.type === 9) {
              relay.ready = true;
              updateStatus();
            } else if (pkt.type === 3) {
              handleInbound(pkt.payload);
            }
          }
        };
        socket.onclose = () => {
          if (relay.socket !== socket) return;
          relay.socket = null;
          relay.ready = false;
          updateStatus();
          retryRelay(relay);
        };
      } catch {
        retryRelay(relay);
      }
    }

    function closeRelay(relay) {
      clearTimeout(relay.retry);
      relay.retry = null;
      relay.ready = false;
      const socket = relay.socket;
      relay.socket = null;
      try { socket?.close(); } catch { /* The relay can still be reopened. */ }
    }

    function connectionChanged() {
      if (isOffline()) {
        relays.forEach(closeRelay);
      } else {
        for (const relay of relays) {
          if (relay.socket && inactive(relay)) closeRelay(relay);
          connectRelay(relay);
        }
      }
      updateStatus();
    }

    function resumeConnections() {
      if (globalThis.document?.visibilityState !== 'hidden') connectionChanged();
    }

    connectionChanged();
    globalThis.addEventListener?.('online', connectionChanged);
    globalThis.addEventListener?.('offline', connectionChanged);
    globalThis.addEventListener?.('pageshow', resumeConnections);
    globalThis.document?.addEventListener('visibilitychange', resumeConnections);
    const pingTimer = setInterval(() => {
      for (const relay of relays) {
        if (!relay.socket) continue;
        if (inactive(relay)) {
          closeRelay(relay);
          retryRelay(relay);
        } else if (relay.ready && relay.socket.readyState === 1) {
          sendControl(relay, new Uint8Array([0xc0, 0x00]));
        }
      }
      updateStatus();
    }, 25000);

    function publish(payload) {
      if (closed) return;
      const env = JSON.stringify({ ...payload, sender: clientId, ts: Date.now() });
      if (bc) { try { bc.postMessage(env); } catch { /* ignore */ } }
      for (const relay of relays) {
        if (relay.ready && relay.socket?.readyState === 1) {
          try { relay.socket.send(mqttPubPkt(topicInfo.mqttTopic, env)); } catch { /* Retry with the next snapshot. */ }
        }
      }
    }

    function disconnect() {
      closed = true;
      clearInterval(pingTimer);
      if (bc) { try { bc.close(); } catch { /* ignore */ } }
      relays.forEach(closeRelay);
      globalThis.removeEventListener?.('online', connectionChanged);
      globalThis.removeEventListener?.('offline', connectionChanged);
      globalThis.removeEventListener?.('pageshow', resumeConnections);
      globalThis.document?.removeEventListener('visibilitychange', resumeConnections);
      updateStatus();
    }

    return {
      roomCode: topicInfo.roomCode,
      clientId,
      publish,
      disconnect,
      getStatus: () => status,
    };
  }

  return {
    generateRoomCode,
    normalizeRoomCode,
    deriveTopic,
    mqttConnectPkt,
    mqttSubPkt,
    mqttPubPkt,
    mqttDecode,
    resolvePriority,
    encodeSnapshot,
    decodeSnapshot,
    createSession,
  };
}));
