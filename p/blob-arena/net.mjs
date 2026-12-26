export const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(random = Math.random, length = 6) {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[Math.floor(random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length < 3 || cleaned.length > 12) return null;
  return cleaned;
}

export function peerIdForRoom(code) {
  const norm = normalizeRoomCode(code);
  return norm ? `blob-arena-v1-${norm}` : null;
}

export function parseRoomFromSearch(search) {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
    return normalizeRoomCode(params.get("room") || "");
  } catch {
    return null;
  }
}

export function buildRoomUrl(baseHref, code) {
  const norm = normalizeRoomCode(code);
  const url = new URL(baseHref);
  if (norm) url.searchParams.set("room", norm);
  else url.searchParams.delete("room");
  return url.toString();
}

export class RoomNetwork {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.mode = "solo"; // solo | host | guest
    this.status = "solo"; // solo | connecting | hosting | connected | fallback
    this.roomCode = null;
    this.localId = `p_${Math.random().toString(36).slice(2, 9)}`;

    this._peer = null;
    this._hostConn = null;
    this._guests = new Map(); // guestId -> { type: 'rtc'|'bc', conn, lastSeen }
    this._bc = null;
    this._connectTimer = null;
    this._bcHeartbeat = null;
  }

  get humanCount() {
    if (this.mode === "host") return 1 + this._guests.size;
    if (this.mode === "guest" && this.status === "connected") return Math.max(2, this._remoteHumanCount || 2);
    return 1;
  }

  _setStatus(status, detail = "") {
    this.status = status;
    this.cb.onStatus?.({ mode: this.mode, status, roomCode: this.roomCode, detail, humanCount: this.humanCount });
  }

  close() {
    if (this._connectTimer) {
      clearTimeout(this._connectTimer);
      this._connectTimer = null;
    }
    if (this._rtcDelayTimer) {
      clearTimeout(this._rtcDelayTimer);
      this._rtcDelayTimer = null;
    }
    if (this._bcHeartbeat) {
      clearInterval(this._bcHeartbeat);
      this._bcHeartbeat = null;
    }
    if (this._bc) {
      try {
        if (this.mode === "guest") this._bc.postMessage({ t: "leave", from: this.localId });
        else if (this.mode === "host") this._bc.postMessage({ t: "host-leave", from: this.localId });
        this._bc.close();
      } catch {
        // ignore
      }
      this._bc = null;
    }
    if (this._onBeforeUnload && typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this._onBeforeUnload);
      this._onBeforeUnload = null;
    }
    for (const g of this._guests.values()) {
      if (g.conn) {
        try {
          g.conn.close();
        } catch {
          // ignore
        }
      }
    }
    this._guests.clear();
    if (this._hostConn) {
      try {
        this._hostConn.close();
      } catch {
        // ignore
      }
      this._hostConn = null;
    }
    if (this._peer) {
      try {
        this._peer.destroy();
      } catch {
        // ignore
      }
      this._peer = null;
    }
    this.mode = "solo";
    this.roomCode = null;
    this._via = null;
    this._hostId = null;
    this._rejoiningHostId = null;
    this._setStatus("solo");
  }

  hostRoom(code, profile = null) {
    this.close();
    if (profile) this._lastProfile = profile;
    const norm = normalizeRoomCode(code) || generateRoomCode();
    this.mode = "host";
    this.roomCode = norm;
    const peerId = peerIdForRoom(norm);
    this._setStatus("connecting", "Opening room...");

    // Local same-browser BroadcastChannel so multiple tabs join instantly
    if (typeof BroadcastChannel !== "undefined") {
      this._bc = new BroadcastChannel(peerId);
      this._bc.onmessage = (ev) => this._handleHostBroadcast(ev.data);
      this._bc.postMessage({ t: "host-claim", from: this.localId });
      if (typeof window !== "undefined") {
        this._onBeforeUnload = () => {
          try {
            this._bc?.postMessage({ t: "host-leave", from: this.localId });
          } catch {
            // ignore
          }
        };
        window.addEventListener("beforeunload", this._onBeforeUnload);
      }
      this._bcHeartbeat = setInterval(() => {
        const now = Date.now();
        for (const [gid, info] of this._guests.entries()) {
          if (info.type === "bc" && now - info.lastSeen > 6000) {
            this._guests.delete(gid);
            this.cb.onGuestLeave?.(gid);
            this._setStatus(this.status);
          }
        }
      }, 2000);
    }

    // Public WebRTC signaling via PeerJS for cross-device / internet friends
    const PeerCtor = typeof window !== "undefined" ? window.Peer : null;
    if (!PeerCtor) {
      this._setStatus("hosting", "Local tab room ready");
      return norm;
    }

    try {
      const peer = new PeerCtor(peerId, { debug: 0 });
      this._peer = peer;

      peer.on("open", () => {
        if (this._peer !== peer) return;
        this._setStatus("hosting", "Room live — share link");
      });

      peer.on("connection", (conn) => {
        if (this._peer !== peer) return;
        const guestId = `rtc_${conn.peer.slice(-8)}_${Math.random().toString(36).slice(2, 5)}`;
        conn.on("open", () => {
          this._guests.set(guestId, { type: "rtc", conn, lastSeen: Date.now() });
          this._setStatus(this.status);
        });
        conn.on("data", (msg) => {
          const info = this._guests.get(guestId);
          if (info) info.lastSeen = Date.now();
          this._handleGuestMessage(guestId, msg, (reply) => {
            if (conn.open) conn.send(reply);
          });
        });
        conn.on("close", () => {
          if (this._guests.delete(guestId)) {
            this.cb.onGuestLeave?.(guestId);
            this._setStatus(this.status);
          }
        });
        conn.on("error", () => {
          if (this._guests.delete(guestId)) {
            this.cb.onGuestLeave?.(guestId);
            this._setStatus(this.status);
          }
        });
      });

      peer.on("error", (err) => {
        if (this._peer !== peer) return;
        if (err?.type === "unavailable-id") {
          // Room already hosted by someone else — join as guest instead!
          this.joinRoom(norm, this._lastProfile || { name: "Player", skin: "cyan" });
        } else {
          // Still playable locally + over BroadcastChannel
          this._setStatus("hosting", "Room ready (offline/local mode)");
        }
      });
    } catch {
      this._setStatus("hosting", "Room ready (local mode)");
    }

    return norm;
  }

  joinRoom(code, profile = { name: "Player", skin: "cyan" }) {
    this.close();
    const norm = normalizeRoomCode(code);
    if (!norm) {
      this._setStatus("solo");
      return;
    }
    this._lastProfile = profile;
    this.mode = "guest";
    this.roomCode = norm;
    const targetPeerId = peerIdForRoom(norm);
    this._setStatus("connecting", `Joining ${norm}...`);

    let settled = false;
    const settleAsGuest = (via) => {
      if (settled) return;
      settled = true;
      if (this._connectTimer) {
        clearTimeout(this._connectTimer);
        this._connectTimer = null;
      }
      if (this._rtcDelayTimer) {
        clearTimeout(this._rtcDelayTimer);
        this._rtcDelayTimer = null;
      }
      this._setStatus("connected", via === "bc" ? "Connected (same browser)" : "Connected to room");
    };

    // 1. Try BroadcastChannel first (instant for same-browser tabs)
    if (typeof BroadcastChannel !== "undefined") {
      this._bc = new BroadcastChannel(targetPeerId);
      this._bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.to && msg.to !== this.localId) return;
        if (msg.t === "welcome") {
          this._via = "bc";
          this._hostId = msg.from || null;
          this._rejoiningHostId = null;
          this._lastHostSnapAt = Date.now();
          settleAsGuest("bc");
          if (this._bcHeartbeat) clearInterval(this._bcHeartbeat);
          this._bcHeartbeat = setInterval(() => {
            if (this.mode === "guest" && this._via === "bc" && this._bc) {
              if (Date.now() - this._lastHostSnapAt > 15000) {
                this.cb.onHostLost?.(norm);
                return;
              }
              this._bc.postMessage({ t: "ping", from: this.localId });
            }
          }, 1500);
          this.cb.onWelcome?.(msg);
        } else if (msg.t === "host-claim" && msg.from && (!this._hostId || msg.from < this._hostId)) {
          this._rejoiningHostId = msg.from;
          this._bc?.postMessage({ t: "join", to: msg.from, from: this.localId, name: profile.name, skin: profile.skin });
        } else if (msg.t === "host-leave" && this._via === "bc" && (!this._hostId || msg.from === this._hostId)) {
          this.cb.onHostLost?.(norm);
        } else if (msg.t === "snap" && this._via === "bc") {
          if (msg.from && this._hostId && msg.from !== this._hostId) {
            if (msg.from < this._hostId && this._rejoiningHostId !== msg.from) {
              this._rejoiningHostId = msg.from;
              this._bc?.postMessage({ t: "join", to: msg.from, from: this.localId, name: profile.name, skin: profile.skin });
            }
            return;
          }
          this._lastHostSnapAt = Date.now();
          this._remoteHumanCount = msg.humans || 2;
          this.cb.onSnapshot?.(msg.snap);
        } else if (msg.t === "ev" && this._via === "bc") {
          if (msg.from && this._hostId && msg.from !== this._hostId) return;
          this.cb.onEvents?.(msg.events || []);
        }
      };
      this._bc.postMessage({ t: "join", from: this.localId, name: profile.name, skin: profile.skin });
    }

    // 2. Also attempt PeerJS WebRTC connection to remote host (briefly delayed so same-browser BroadcastChannel settles first)
    const PeerCtor = typeof window !== "undefined" ? window.Peer : null;
    const startRtcJoin = () => {
      if (!PeerCtor || settled || this.mode !== "guest") return;
      try {
        const peer = new PeerCtor(undefined, { debug: 0 });
        this._peer = peer;

        peer.on("open", () => {
          if (this._peer !== peer || settled) return;
          const conn = peer.connect(targetPeerId, { reliable: true, serialization: "json" });
          this._hostConn = conn;

          conn.on("open", () => {
            if (settled || this._hostConn !== conn) {
              conn.close();
              return;
            }
            this._via = "rtc";
            conn.send({ t: "join", from: this.localId, name: profile.name, skin: profile.skin });
          });

          conn.on("data", (msg) => {
            if (this._hostConn !== conn || !msg || typeof msg !== "object") return;
            if (msg.t === "welcome") {
              settleAsGuest("rtc");
              this.cb.onWelcome?.(msg);
            } else if (msg.t === "snap") {
              this._remoteHumanCount = msg.humans || 2;
              this.cb.onSnapshot?.(msg.snap);
            } else if (msg.t === "ev") {
              this.cb.onEvents?.(msg.events || []);
            }
          });

          conn.on("close", () => {
            if (this._hostConn === conn && this.mode === "guest" && this._via === "rtc") {
              // Host disconnected — promote to host of this room so play continues!
              this.cb.onHostLost?.(norm);
            }
          });
        });

        peer.on("error", (err) => {
          if (this._peer !== peer || settled) return;
          if (err?.type === "peer-unavailable") {
            // Wait briefly in case BroadcastChannel answers, then host the room
            setTimeout(() => {
              if (!settled && this.mode === "guest") {
                this.cb.onPromoteToHost?.(norm);
              }
            }, 350);
          }
        });
      } catch {
        // Fallback handled by timeout below
      }
    };
    if (PeerCtor) {
      if (this._bc) {
        this._rtcDelayTimer = setTimeout(startRtcJoin, 180);
      } else {
        startRtcJoin();
      }
    }

    // 3. Timeout: if no host answered, seamlessly become the host of this room code!
    this._connectTimer = setTimeout(() => {
      if (!settled && this.mode === "guest") {
        this.cb.onPromoteToHost?.(norm);
      }
    }, 4500);
  }

  _handleHostBroadcast(msg) {
    if (!msg || typeof msg !== "object" || !msg.from || msg.from === this.localId) return;
    if (msg.to && msg.to !== this.localId) return;
    if (msg.t === "host-claim") {
      if (msg.from < this.localId) {
        const code = this.roomCode;
        const profile = this._lastProfile || { name: "Player", skin: "cyan" };
        this.mode = "solo";
        this.joinRoom(code, profile);
      } else {
        this._bc?.postMessage({ t: "host-claim", from: this.localId });
      }
      return;
    }
    const guestId = `bc_${msg.from}`;
    if (msg.t === "leave") {
      if (this._guests.delete(guestId)) {
        this.cb.onGuestLeave?.(guestId);
        this._setStatus(this.status);
      }
      return;
    }
    if (!this._guests.has(guestId) && (msg.t === "join" || msg.t === "respawn" || msg.t === "ping")) {
      this._guests.set(guestId, { type: "bc", from: msg.from, lastSeen: Date.now() });
      this._setStatus(this.status);
    } else if (this._guests.has(guestId)) {
      this._guests.get(guestId).lastSeen = Date.now();
    }
    this._handleGuestMessage(guestId, msg, (reply) => {
      this._bc?.postMessage({ ...reply, from: this.localId, to: msg.from });
    });
  }

  _handleGuestMessage(guestId, msg, reply) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "join") {
      this.cb.onGuestJoin?.(guestId, { name: msg.name, skin: msg.skin });
      reply({ t: "welcome", playerId: guestId, roomCode: this.roomCode });
    } else if (msg.t === "in") {
      this.cb.onGuestInput?.(guestId, msg.dx || 0, msg.dy || 0);
    } else if (msg.t === "split" || msg.t === "eject" || msg.t === "respawn") {
      this.cb.onGuestAction?.(guestId, msg);
    }
  }

  broadcastSnapshot(snap) {
    if (this.mode !== "host") return;
    const payload = { t: "snap", from: this.localId, snap, humans: this.humanCount };
    let hasBc = false;
    for (const g of this._guests.values()) {
      if (g.type === "rtc" && g.conn?.open) {
        try {
          g.conn.send(payload);
        } catch {
          // ignore transient send drop
        }
      } else if (g.type === "bc") {
        hasBc = true;
      }
    }
    if (hasBc && this._bc) {
      this._bc.postMessage(payload);
    }
  }

  broadcastEvents(events) {
    if (this.mode !== "host" || !events.length) return;
    const compact = events.filter((e) => e.type === "kill" || e.type === "virus-burst" || e.type === "eat-cell");
    if (!compact.length) return;
    const payload = { t: "ev", from: this.localId, events: compact };
    let hasBc = false;
    for (const g of this._guests.values()) {
      if (g.type === "rtc" && g.conn?.open) {
        try {
          g.conn.send(payload);
        } catch {
          // ignore
        }
      } else if (g.type === "bc") {
        hasBc = true;
      }
    }
    if (hasBc && this._bc) {
      this._bc.postMessage(payload);
    }
  }

  sendToHost(msg) {
    if (this.mode !== "guest") return;
    const packet = { ...msg, from: this.localId };
    if (this._via === "bc" && this._bc) {
      this._bc.postMessage(packet);
    } else if (this._via === "rtc" && this._hostConn?.open) {
      this._hostConn.send(packet);
    }
  }
}
