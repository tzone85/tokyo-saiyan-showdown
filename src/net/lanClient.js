export class LanMultiplayerClient {
  constructor({
    onMessage,
    onStatusChange,
    WebSocketClass = globalThis.WebSocket,
    BroadcastChannelClass = globalThis.BroadcastChannel,
    fetchImpl = globalThis.fetch,
    locationObj = globalThis.window?.location,
    pingIntervalMs = 2000,
    connectTimeoutMs = 1800,
  } = {}) {
    this.onMessage = onMessage || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.WebSocketClass = WebSocketClass;
    this.BroadcastChannelClass = BroadcastChannelClass;
    this.fetchImpl = fetchImpl;
    this.locationObj = locationObj || {
      protocol: "http:",
      host: "localhost:5173",
      origin: "http://localhost:5173",
    };
    this.pingIntervalMs = pingIntervalMs;
    this.connectTimeoutMs = connectTimeoutMs;

    this.ws = null;
    this.broadcastChannel = null;
    this.connected = false;
    this.transportType = "none";
    this.role = null;
    this.roomCode = null;
    this.mode = "versus";
    this.peerConnected = false;
    this.peerName = null;
    this.pingMs = 0;
    this.lanUrls = [];
    this.activeRooms = [];
    this.pingInterval = null;
    this.inputSeq = 0;
  }

  async fetchLanInfo() {
    if (typeof this.fetchImpl !== "function") {
      this.lanUrls = [this.locationObj.origin];
      return { urls: this.lanUrls, activeRooms: [] };
    }
    try {
      const res = await this.fetchImpl("/api/lan-info", { cache: "no-store" });
      if (!res.ok) throw new Error("LAN endpoint unavailable");
      const data = await res.json();
      this.lanUrls = data.urls || [];
      this.activeRooms = data.activeRooms || [];
      return data;
    } catch {
      this.lanUrls = [this.locationObj.origin];
      return { urls: this.lanUrls, activeRooms: [] };
    }
  }

  connect() {
    if (this.ws && this.ws.readyState === 1) {
      return Promise.resolve(true);
    }

    this.setupBroadcastChannel();

    if (typeof this.WebSocketClass !== "function") {
      this.transportType = this.broadcastChannel ? "broadcast" : "none";
      this.connected = Boolean(this.broadcastChannel);
      this.emitStatus();
      return Promise.resolve(this.connected);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };

      const protocol = this.locationObj.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${this.locationObj.host}/ws-lan`;
      const ws = new this.WebSocketClass(wsUrl);

      const timeout = setTimeout(() => {
        this.transportType = this.broadcastChannel ? "broadcast" : "none";
        this.connected = Boolean(this.broadcastChannel);
        this.emitStatus();
        finish(this.connected);
      }, this.connectTimeoutMs);

      ws.addEventListener("open", () => {
        clearTimeout(timeout);
        this.ws = ws;
        this.connected = true;
        this.transportType = "websocket";
        this.startPingLoop();
        this.emitStatus();
        finish(true);
      });

      ws.addEventListener("message", (event) => {
        try {
          const msg = JSON.parse(event.data);
          this.handleIncomingMessage(msg, "websocket");
        } catch {
          // ignore malformed JSON
        }
      });

      ws.addEventListener("close", () => {
        clearTimeout(timeout);
        this.stopPingLoop();
        if (this.transportType === "websocket") {
          this.transportType = this.broadcastChannel ? "broadcast" : "none";
          this.connected = Boolean(this.broadcastChannel);
        }
        this.emitStatus();
        finish(this.connected);
      });
    });
  }

  setupBroadcastChannel() {
    if (this.broadcastChannel || typeof this.BroadcastChannelClass !== "function") {
      return;
    }
    this.broadcastChannel = new this.BroadcastChannelClass("tokyo-saiyan-lan-channel");
    this.broadcastChannel.onmessage = (event) => {
      if (this.transportType === "websocket") return;
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      this.handleBroadcastFallback(msg);
    };
  }

  handleBroadcastFallback(msg) {
    if (msg.type === "join_room") {
      if (
        this.role === "host" &&
        (!msg.roomCode || msg.roomCode === "AUTO" || msg.roomCode === this.roomCode)
      ) {
        this.peerConnected = true;
        this.peerName = msg.playerName || "Player 2";
        this.broadcastChannel.postMessage({
          type: "room_joined",
          roomCode: this.roomCode,
          mode: this.mode,
          role: "guest",
          hostName: "Host Saiyan",
          guestName: this.peerName,
        });
        this.handleIncomingMessage(
          {
            type: "peer_joined",
            roomCode: this.roomCode,
            mode: this.mode,
            guestName: this.peerName,
          },
          "broadcast",
        );
      }
      return;
    }

    if (msg.type === "room_joined" && this.role === "joining") {
      this.handleIncomingMessage(msg, "broadcast");
      return;
    }

    if (msg.roomCode === this.roomCode) {
      this.handleIncomingMessage(msg, "broadcast");
    }
  }

  handleIncomingMessage(msg, source) {
    if (msg.type === "pong" && typeof msg.clientTime === "number") {
      this.pingMs = Math.max(1, Date.now() - msg.clientTime);
      this.emitStatus();
      return;
    }

    if (msg.type === "room_created") {
      this.role = "host";
      this.roomCode = msg.roomCode;
      this.mode = msg.mode || this.mode;
      this.peerConnected = false;
      if (Array.isArray(msg.lanUrls) && msg.lanUrls.length > 0) {
        this.lanUrls = msg.lanUrls;
      }
    } else if (msg.type === "room_joined") {
      this.role = "guest";
      this.roomCode = msg.roomCode;
      this.mode = msg.mode || this.mode;
      this.peerConnected = true;
      this.peerName = msg.hostName || "Host Saiyan";
    } else if (msg.type === "peer_joined") {
      this.peerConnected = true;
      this.peerName = msg.guestName || "Player 2";
    } else if (msg.type === "peer_left") {
      this.peerConnected = false;
    } else if (msg.type === "rooms_list") {
      this.activeRooms = msg.rooms || [];
    } else if (msg.type === "mode_change" && msg.mode) {
      this.mode = msg.mode;
    }

    this.emitStatus();
    this.onMessage(msg, source);
  }

  async hostRoom({ roomCode = "SAJN", mode = "versus", playerName = "Host Saiyan" } = {}) {
    await this.connect();
    await this.fetchLanInfo();
    this.role = "host";
    this.roomCode = String(roomCode).toUpperCase();
    this.mode = mode;

    const payload = {
      type: "create_room",
      roomCode: this.roomCode,
      mode,
      playerName,
    };

    if (this.transportType === "websocket" && this.ws?.readyState === 1) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.handleIncomingMessage(
        {
          type: "room_created",
          roomCode: this.roomCode,
          mode,
          role: "host",
          lanUrls: [`${this.locationObj.origin}/?room=${this.roomCode}`],
        },
        "broadcast",
      );
    }
  }

  async joinRoom({ roomCode = "AUTO", playerName = "Player 2" } = {}) {
    await this.connect();
    this.role = "joining";
    const normalized = String(roomCode).trim().toUpperCase();

    this.send({
      type: "join_room",
      roomCode: normalized,
      playerName,
    });
  }

  requestRoomList() {
    this.send({ type: "list_rooms" });
  }

  sendGuestInput(input) {
    if (this.role !== "guest") return;
    this.inputSeq += 1;
    this.send({
      type: "guest_input",
      roomCode: this.roomCode,
      seq: this.inputSeq,
      input,
      sentAt: Date.now(),
    });
  }

  sendSnapshot(snapshot) {
    if (this.role !== "host") return;
    this.send({
      type: "state_snapshot",
      roomCode: this.roomCode,
      snapshot,
      sentAt: Date.now(),
    });
  }

  sendMatchStart(snapshot) {
    if (this.role !== "host") return;
    this.send({
      type: "match_start",
      roomCode: this.roomCode,
      mode: this.mode,
      snapshot,
    });
  }

  sendRematch(snapshot) {
    this.send({
      type: "rematch",
      roomCode: this.roomCode,
      snapshot,
    });
  }

  sendModeChange(mode) {
    this.mode = mode;
    this.send({
      type: "mode_change",
      roomCode: this.roomCode,
      mode,
    });
    this.emitStatus();
  }

  send(payload) {
    if (this.transportType === "websocket" && this.ws?.readyState === 1) {
      this.ws.send(JSON.stringify(payload));
    } else if (this.broadcastChannel) {
      this.broadcastChannel.postMessage(payload);
    }
  }

  sendPing() {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: "ping", clientTime: Date.now() }));
    }
  }

  startPingLoop() {
    this.stopPingLoop();
    this.pingInterval = setInterval(
      this.sendPing.bind(this),
      this.pingIntervalMs,
    );
  }

  stopPingLoop() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  disconnect() {
    this.stopPingLoop();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.role = null;
    this.roomCode = null;
    this.peerConnected = false;
    this.emitStatus();
  }

  emitStatus() {
    this.onStatusChange({
      connected: this.connected,
      transportType: this.transportType,
      role: this.role,
      roomCode: this.roomCode,
      mode: this.mode,
      peerConnected: this.peerConnected,
      peerName: this.peerName,
      pingMs: this.pingMs,
      lanUrls: this.lanUrls,
      activeRooms: this.activeRooms,
    });
  }
}
