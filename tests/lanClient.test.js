import { describe, expect, it } from "vitest";
import { LanMultiplayerClient } from "../src/net/lanClient.js";

class FakeWebSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    this.listeners = {};
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type, fn) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(fn);
  }

  emit(type, payload = {}) {
    for (const fn of this.listeners[type] || []) {
      fn(payload);
    }
  }

  open() {
    this.readyState = 1;
    this.emit("open");
  }

  receiveJson(obj) {
    this.emit("message", { data: JSON.stringify(obj) });
  }

  send(data) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = 3;
    this.emit("close");
  }
}

class FakeBroadcastChannel {
  static channels = [];

  constructor(name) {
    this.name = name;
    this.onmessage = null;
    FakeBroadcastChannel.channels.push(this);
  }

  postMessage(data) {
    for (const ch of FakeBroadcastChannel.channels) {
      if (ch !== this && ch.name === this.name && typeof ch.onmessage === "function") {
        ch.onmessage({ data });
      }
    }
  }
}

describe("LanMultiplayerClient (WebSocket & BroadcastChannel hybrid transport)", () => {
  it("fetches LAN info, connects over WebSocket, hosts/joins rooms, measures ping, and sends snapshots/inputs", async () => {
    FakeWebSocket.instances = [];
    const received = [];
    const statuses = [];

    const client = new LanMultiplayerClient({
      WebSocketClass: FakeWebSocket,
      BroadcastChannelClass: null,
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          urls: ["http://192.168.1.42:5173"],
          activeRooms: [{ roomCode: "SAJN", mode: "versus" }],
        }),
      }),
      locationObj: {
        protocol: "http:",
        host: "192.168.1.42:5173",
        origin: "http://192.168.1.42:5173",
      },
      onMessage: (msg) => received.push(msg),
      onStatusChange: (st) => statuses.push(st),
    });

    const connectPromise = client.connect();
    const ws = FakeWebSocket.instances[0];
    ws.open();
    expect(await connectPromise).toBe(true);
    // Calling connect again when already open returns immediately
    expect(await client.connect()).toBe(true);

    // Host a room
    await client.hostRoom({ roomCode: "sajn", mode: "versus", playerName: "Host" });
    expect(ws.sent.some((m) => m.type === "create_room" && m.roomCode === "SAJN")).toBe(true);

    // Simulate server responses
    ws.receiveJson({
      type: "room_created",
      roomCode: "SAJN",
      mode: "versus",
      lanUrls: ["http://192.168.1.42:5173/?room=SAJN"],
    });
    ws.receiveJson({
      type: "peer_joined",
      roomCode: "SAJN",
      guestName: "Player 2",
    });
    expect(client.peerConnected).toBe(true);

    // Host sends snapshot, match start, mode change, rematch, room list, and ping
    client.sendSnapshot({ tick: 10 });
    client.sendMatchStart({ tick: 0 });
    client.sendModeChange("coop");
    client.sendRematch({ tick: 0 });
    client.requestRoomList();
    client.sendPing();

    ws.receiveJson({ type: "pong", clientTime: Date.now() - 12 });
    expect(client.pingMs).toBeGreaterThanOrEqual(1);

    ws.receiveJson({ type: "rooms_list", rooms: [{ roomCode: "SAJN" }] });
    expect(client.activeRooms).toHaveLength(1);

    ws.receiveJson({ type: "mode_change", mode: "versus" });
    expect(client.mode).toBe("versus");

    ws.receiveJson({ type: "peer_left" });
    expect(client.peerConnected).toBe(false);

    // Now test Guest role sending guest_input
    await client.joinRoom({ roomCode: "SAJN", playerName: "P2" });
    ws.receiveJson({
      type: "room_joined",
      roomCode: "SAJN",
      mode: "versus",
      hostName: "Host",
    });
    expect(client.role).toBe("guest");
    client.sendGuestInput({ forward: true });
    expect(ws.sent.some((m) => m.type === "guest_input")).toBe(true);

    client.disconnect();
    expect(client.role).toBeNull();
  });

  it("falls back to BroadcastChannel when WebSocket is unavailable or fails", async () => {
    FakeBroadcastChannel.channels = [];
    const hostMessages = [];
    const guestMessages = [];

    const hostClient = new LanMultiplayerClient({
      WebSocketClass: null,
      BroadcastChannelClass: FakeBroadcastChannel,
      fetchImpl: async () => {
        throw new Error("offline");
      },
      onMessage: (m) => hostMessages.push(m),
    });

    const guestClient = new LanMultiplayerClient({
      WebSocketClass: null,
      BroadcastChannelClass: FakeBroadcastChannel,
      fetchImpl: null,
      onMessage: (m) => guestMessages.push(m),
    });

    await hostClient.hostRoom({ roomCode: "TAB1", mode: "versus" });
    expect(hostClient.transportType).toBe("broadcast");

    const noFetchInfo = await guestClient.fetchLanInfo();
    expect(noFetchInfo.urls).toHaveLength(1);

    await guestClient.joinRoom({ roomCode: "TAB1", playerName: "Tab 2" });
    expect(hostClient.peerConnected).toBe(true);
    expect(guestClient.role).toBe("guest");

    guestClient.sendGuestInput({ jump: true });
    expect(hostMessages.some((m) => m.type === "guest_input")).toBe(true);

    hostClient.sendSnapshot({ tick: 5 });
    expect(guestMessages.some((m) => m.type === "state_snapshot")).toBe(true);
  });

  it("falls back on WebSocket connection timeout or close", async () => {
    FakeWebSocket.instances = [];
    FakeBroadcastChannel.channels = [];

    const client = new LanMultiplayerClient({
      WebSocketClass: FakeWebSocket,
      BroadcastChannelClass: FakeBroadcastChannel,
      connectTimeoutMs: 15,
      fetchImpl: async () => ({ ok: false }),
    });

    const fallbackInfo = await client.fetchLanInfo();
    expect(fallbackInfo.urls).toHaveLength(1);

    const connected = await client.connect();
    expect(connected).toBe(true);
    expect(client.transportType).toBe("broadcast");

    // Also test WebSocket closing after opening
    const wsClient = new LanMultiplayerClient({
      WebSocketClass: FakeWebSocket,
      BroadcastChannelClass: FakeBroadcastChannel,
    });
    const p = wsClient.connect();
    const lastWs = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    lastWs.open();
    await p;
    lastWs.emit("message", { data: "{invalid-json" });
    lastWs.close();
    expect(wsClient.transportType).toBe("broadcast");
  });
});
