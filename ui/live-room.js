(function (root) {
  'use strict';

  function connect(code, options) {
    const { viewer, hostId, onSnapshot, readSnapshot, onRevision, onDelivery } = options;
    let host = viewer ? null : hostId;
    let revision = viewer ? 0 : options.revision || 0;
    let confirmed = 0;
    let lastReceived = null;
    let status = 'connecting';
    let closed = false;
    let snapshot = null;

    function sendLatest() {
      if (viewer) transport.publish({ kind: 'sb_watch' });
      else if (snapshot) transport.publish({ kind: 'sb_public_state', host, revision, state: snapshot });
    }

    function statusText() {
      if (viewer) {
        if (!lastReceived) return 'Waiting for the scorekeeper';
        const age = Date.now() - lastReceived;
        return age > 15000 ? `Waiting for an update · showing update ${revision}`
          : `Received update ${revision} at ` + new Date(lastReceived).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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
        if (msg.revision < revision) return;
        lastReceived = Date.now();
        if (msg.revision > revision) {
          revision = msg.revision;
          onSnapshot(msg.state);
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

    return {
      roomCode: transport.roomCode,
      statusText,
      connectionStatus: () => status,
      update() {
        if (!viewer) {
          revision++;
          snapshot = readSnapshot();
          onRevision(revision);
        }
        sendLatest();
        onDelivery();
      },
      disconnect() {
        closed = true;
        clearInterval(retry);
        transport.disconnect();
      },
    };
  }

  root.SCTMG_LIVE_ROOM = { connect };
}(globalThis));
