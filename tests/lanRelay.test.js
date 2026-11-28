import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
  attachLanRelayToHttpServer,
  createLanRoomManager,
  tokyoSaiyanLanVitePlugin,
} from "../server/lanRelayPlugin.js";

function createMockPeer() {
  const inbox = [];
  return {
    readyState: 1,
    inbox,
    send(raw) {
      inbox.push(JSON.parse(raw));
    },
    lastMessage() {
      return inbox[inbox.length - 1];
    },
  };
}

describe("LAN WebSocket Relay Room Manager (/ws-lan & /api/lan-info)", () => {
  it("pairs a Host and Guest in the same LAN room and relays inputs, snapshots, and disconnects", () => {
    const manager = createLanRoomManager({ getPort: () => 5173 });
    const hostPeer = manager.connectPeer(createMockPeer());
    const guestPeer = manager.connectPeer(createMockPeer());

    // 1. Host creates room
    manager.handlePeerMessage(hostPeer, {
      type: "create_room",
      roomCode: "TOKY",
      mode: "versus",
      playerName: "Ahlumile",
    });

    expect(hostPeer.lastMessage().type).toBe("room_created");
    expect(hostPeer.lastMessage().roomCode).toBe("TOKY");

    // 2. Guest joins room
    manager.handlePeerMessage(guestPeer, {
      type: "join_room",
      roomCode: "TOKY",
      playerName: "Dad",
    });

    expect(guestPeer.lastMessage().type).toBe("room_joined");
    expect(guestPeer.lastMessage().hostName).toBe("Ahlumile");
    expect(hostPeer.lastMessage().type).toBe("peer_joined");
    expect(hostPeer.lastMessage().guestName).toBe("Dad");

    // 3. Guest sends input -> Host receives it
    manager.handlePeerMessage(guestPeer, {
      type: "guest_input",
      seq: 1,
      input: { forward: true, kiOrb: true },
    });
    expect(hostPeer.lastMessage().type).toBe("guest_input");
    expect(hostPeer.lastMessage().input).toEqual({ forward: true, kiOrb: true });

    // 4. Host sends state_snapshot -> Guest receives it
    manager.handlePeerMessage(hostPeer, {
      type: "state_snapshot",
      snapshot: { tick: 42, winner: null },
    });
    expect(guestPeer.lastMessage().type).toBe("state_snapshot");
    expect(guestPeer.lastMessage().snapshot.tick).toBe(42);

    // 5. Guest disconnects -> Host is notified
    manager.disconnectPeer(guestPeer);
    expect(hostPeer.lastMessage().type).toBe("peer_left");
    expect(hostPeer.lastMessage().role).toBe("guest");
  });

  it("serves /api/lan-info with active rooms and LAN addresses", () => {
    const manager = createLanRoomManager({ getPort: () => 5173 });
    const hostPeer = manager.connectPeer(createMockPeer());
    manager.handlePeerMessage(hostPeer, {
      type: "create_room",
      roomCode: "SAJN",
      mode: "coop",
      playerName: "Saiyan 1",
    });

    let body = "";
    const headers = {};
    const handled = manager.handleApiRequest(
      { url: "/api/lan-info" },
      {
        statusCode: 0,
        setHeader(k, v) {
          headers[k] = v;
        },
        end(payload) {
          body = payload;
        },
      },
    );

    expect(handled).toBe(true);
    const parsed = JSON.parse(body);
    expect(parsed.port).toBe(5173);
    expect(parsed.activeRooms).toHaveLength(1);
    expect(parsed.activeRooms[0].roomCode).toBe("SAJN");
    expect(parsed.activeRooms[0].mode).toBe("coop");
    expect(manager.handleApiRequest({ url: "/other" }, {})).toBe(false);
  });

  it("handles ping, list_rooms, AUTO room join, room errors, mode_change, host leave, and Vite plugin middleware", () => {
    const manager = createLanRoomManager({ getPort: () => 5173 });
    const host = manager.connectPeer(createMockPeer());
    const guest1 = manager.connectPeer(createMockPeer());
    const guest2 = manager.connectPeer(createMockPeer());

    // Ping -> Pong
    manager.handlePeerMessage(host, { type: "ping", clientTime: 1000 });
    expect(host.lastMessage().type).toBe("pong");

    // Join when no rooms exist -> room_error
    manager.handlePeerMessage(guest1, { type: "join_room", roomCode: "NONE" });
    expect(guest1.lastMessage().type).toBe("room_error");

    // Host creates room, Guest1 joins via AUTO
    manager.handlePeerMessage(host, { type: "create_room", roomCode: "AUTO1" });
    manager.handlePeerMessage(guest1, { type: "join_room", roomCode: "AUTO" });
    expect(guest1.lastMessage().type).toBe("room_joined");

    // Guest2 tries to join already-full room -> room_error
    manager.handlePeerMessage(guest2, { type: "join_room", roomCode: "AUTO1" });
    expect(guest2.lastMessage().type).toBe("room_error");

    // List rooms & mode change
    manager.handlePeerMessage(host, { type: "list_rooms" });
    expect(host.lastMessage().type).toBe("rooms_list");

    manager.handlePeerMessage(host, { type: "mode_change", mode: "coop" });
    expect(guest1.lastMessage().type).toBe("mode_change");

    // Host disconnects -> notifies Guest1 and deletes room
    manager.disconnectPeer(host);
    expect(guest1.lastMessage().type).toBe("peer_left");
    expect(manager.rooms.size).toBe(0);

    // Test attachLanRelayToHttpServer and Vite plugin hooks using mock EventEmitter server
    const fakeHttpServer = new EventEmitter();
    fakeHttpServer.address = () => ({ port: 5173 });
    const attached = attachLanRelayToHttpServer(fakeHttpServer);

    const fakeWs = new EventEmitter();
    fakeWs.readyState = 1;
    fakeWs.sent = [];
    fakeWs.send = (d) => fakeWs.sent.push(JSON.parse(d));
    attached.wss.emit("connection", fakeWs);
    fakeWs.emit("message", JSON.stringify({ type: "ping", clientTime: 123 }));
    expect(fakeWs.sent[0].type).toBe("pong");
    fakeWs.emit("message", "not-json");
    fakeWs.emit("close");

    // Trigger upgrade event on fakeHttpServer for non-LAN and /ws-lan paths
    attached.wss.handleUpgrade = (_req, _socket, _head, cb) => cb(fakeWs);
    fakeHttpServer.emit("upgrade", { url: "/other" }, {}, Buffer.alloc(0));
    fakeHttpServer.emit("upgrade", { url: "/ws-lan" }, {}, Buffer.alloc(0));

    // Vite plugin configureServer & configurePreviewServer
    const plugin = tokyoSaiyanLanVitePlugin();
    const middlewares = [];
    const viteServer = {
      httpServer: new EventEmitter(),
      config: { server: { port: 5173 }, preview: { port: 4173 } },
      middlewares: { use: (fn) => middlewares.push(fn) },
    };
    plugin.configureServer(viteServer);
    plugin.configurePreviewServer(viteServer);
    expect(middlewares).toHaveLength(2);
    let nextCalled = 0;
    for (const mw of middlewares) {
      mw({ url: "/other" }, {}, () => {
        nextCalled += 1;
      });
    }
    expect(nextCalled).toBe(2);

    // Hit /api/lan-info through both dev and preview middlewares
    for (const mw of middlewares) {
      let ended = false;
      mw(
        { url: "/api/lan-info" },
        {
          setHeader() {},
          end() {
            ended = true;
          },
        },
        () => {},
      );
      expect(ended).toBe(true);
    }
  });
});
