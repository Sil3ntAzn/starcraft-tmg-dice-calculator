(function (root) {
  'use strict';

  const VIEWER_CACHE = 'sctmg_live_viewer_v1';
  const isOffline = () => root.navigator?.onLine === false;

  function cachedRooms() {
    try {
      const rooms = JSON.parse(root.localStorage.getItem(VIEWER_CACHE) || '[]');
      return Array.isArray(rooms) ? rooms : [];
    } catch { return []; }
  }

  function getCachedSnapshot(code) {
    return cachedRooms().find((row) => row?.code === code && row.host && row.state?.p1 && row.state?.p2
      && Number.isSafeInteger(row.revision) && row.revision > 0) || null;
  }

  function cacheSnapshot(code, msg, receivedAt) {
    const rooms = cachedRooms();
    const existing = rooms.find((row) => row?.code === code && row.host === msg.host);
    if (existing && (existing.revision > msg.revision
      || (existing.revision === msg.revision && (existing.sampledAt || 0) > (msg.sampledAt || 0)))) return;
    const remaining = rooms.filter((row) => row?.code !== code);
    const saved = { code, host: msg.host, revision: msg.revision, sampledAt: msg.sampledAt, state: msg.state, receivedAt };
    try { root.localStorage.setItem(VIEWER_CACHE, JSON.stringify([saved, ...remaining].slice(0, 8))); }
    catch { /* Viewer updates continue when device storage is unavailable. */ }
  }

  function connect(code, options) {
    const { viewer, hostId, onSnapshot, onClockSample, readSnapshot, onRevision, onDelivery } = options;
    const cached = viewer ? options.cached : null;
    let host = viewer ? cached?.host || null : hostId;
    let revision = viewer ? cached?.revision || 0 : options.revision || 0;
    let confirmed = 0;
    let lastReceived = cached?.receivedAt || 0;
    let lastSample = cached?.sampledAt || 0;
    let fresh = false;
    let status = 'connecting';
    let closed = false;

    function sendLatest() {
      if (viewer) transport.publish({ kind: 'sb_watch' });
      else if (revision) transport.publish({ kind: 'sb_public_state', host, revision, sampledAt: Date.now(), state: readSnapshot() });
    }

    function viewerIsCurrent() {
      return fresh && !isOffline() && Date.now() - lastReceived <= 15000;
    }

    function statusText() {
      if (viewer) {
        if (!revision) return isOffline() ? 'Offline · waiting for the scorekeeper' : 'Waiting for the scorekeeper';
        const time = lastReceived ? ' at ' + new Date(lastReceived).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
        if (!viewerIsCurrent()) {
          const minutes = Math.floor(Math.max(0, Date.now() - lastReceived) / 60000);
          const age = !lastReceived ? '' : ` · last update ${minutes ? `${minutes} min ago` : 'less than 1 min ago'}`;
          return `${isOffline() ? 'Offline' : 'Waiting for the scorekeeper'} · showing saved update ${revision}${time}${age}`;
        }
        return `Received update ${revision}${time}`;
      }
      if (confirmed !== revision || !lastReceived) return `Update ${revision} pending viewer confirmation${confirmed ? ` · Last confirmed: ${confirmed}` : ''}`;
      if (Date.now() - lastReceived > 15000) return `Update ${confirmed} confirmed · waiting for viewer`;
      return `Viewer confirmed update ${confirmed} at ` + new Date(lastReceived).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }

    const transport = root.SCTMG_LIVE_SYNC.createSession(code, {
      onStatus: (next) => {
        status = next.status;
        queueMicrotask(() => {
          if (closed) return;
          if (status === 'connected' || status === 'local') sendLatest();
          onDelivery();
        });
      },
      onState: (msg) => {
        if (!viewer) {
          if (msg.kind === 'sb_watch') sendLatest();
          if (msg.kind === 'sb_received' && msg.host === host && msg.revision === revision) {
            confirmed = revision;
            lastReceived = Date.now();
            onDelivery();
          }
          return;
        }
        if (msg.kind !== 'sb_public_state' || !msg.host || (host && host !== msg.host) || !msg.state?.p1 || !msg.state?.p2
          || !Number.isSafeInteger(msg.revision) || msg.revision < 1) return;
        host = msg.host;
        const sampledAt = Number.isFinite(msg.sampledAt) ? msg.sampledAt : 0;
        if (msg.revision < revision || (msg.revision === revision && sampledAt < lastSample)) return;
        if (msg.revision === revision && sampledAt === lastSample) {
          transport.publish({ kind: 'sb_received', host, revision });
          return;
        }
        const missed = revision > 0 && (!viewerIsCurrent() || msg.revision > revision + 1);
        lastReceived = Date.now();
        fresh = true;
        if (msg.revision > revision) {
          revision = msg.revision;
          lastSample = sampledAt;
          onSnapshot(msg.state, missed, host);
          cacheSnapshot(code, msg, lastReceived);
        } else if (sampledAt > lastSample) {
          lastSample = sampledAt;
          onClockSample?.(msg.state);
          cacheSnapshot(code, msg, lastReceived);
        }
        transport.publish({ kind: 'sb_received', host, revision });
        onDelivery();
      },
    });
    const retry = setInterval(() => {
      // Repeat the latest snapshot or request so both sides can recover from a brief disconnect.
      sendLatest();
      onDelivery();
    }, 5000);

    function refreshRoom() {
      if (closed) return;
      const offline = isOffline();
      if (offline) fresh = false;
      if (root.document?.visibilityState === 'hidden') return;
      if (!offline) sendLatest();
      onDelivery();
    }

    root.addEventListener?.('online', refreshRoom);
    root.addEventListener?.('offline', refreshRoom);
    root.addEventListener?.('pageshow', refreshRoom);
    root.document?.addEventListener('visibilitychange', refreshRoom);

    return {
      roomCode: transport.roomCode,
      statusText,
      connectionStatus: () => status,
      viewerIsCurrent,
      update() {
        if (!viewer) {
          revision++;
          onRevision(revision);
        }
        sendLatest();
        onDelivery();
      },
      disconnect() {
        closed = true;
        clearInterval(retry);
        root.removeEventListener?.('online', refreshRoom);
        root.removeEventListener?.('offline', refreshRoom);
        root.removeEventListener?.('pageshow', refreshRoom);
        root.document?.removeEventListener('visibilitychange', refreshRoom);
        transport.disconnect();
      },
    };
  }

  root.SCTMG_LIVE_ROOM = { connect, getCachedSnapshot };
}(globalThis));
