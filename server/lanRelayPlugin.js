import os from "node:os";
import { WebSocketServer } from "ws";

export function getLocalLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  for (const [name, netList] of Object.entries(interfaces)) {
    for (const net of netList ?? []) {
      if (net.family === "IPv4" && !net.internal) {
        addresses.push({
          interface: name,
          address: net.address,
        });
      }
    }
  }

  return addresses;
}

export function createLanRoomManager({ getPort } = {}) {
  const rooms = new Map();

  function connectPeer(peer) {
    peer.peerId = peer.peerId || `peer-${Math.random().toString(36).slice(2, 9)}`;
    peer.roomCode = null;
    peer.role = null;
    peer.playerName = "Saiyan";
    return peer;
  }

  function handlePeerMessage(peer, msg) {
    handleMessage(peer, msg, rooms, getPort);
  }

  function disconnectPeer(peer) {
    leaveCurrentRoom(peer, rooms);
  }

  function handleApiRequest(req, res) {
    const url = req.url || "";
    if (!url.startsWith("/api/lan-info")) {
      return false;
    }

    const addresses = getLocalLanAddresses();
    const port = (typeof getPort === "function" ? getPort() : null) || 5173;
    const activeRooms = Array.from(rooms.values()).map((room) => ({
      roomCode: room.roomCode,
      mode: room.mode,
      hostName: room.hostName,
      hasGuest: Boolean(room.guest),
      createdAt: room.createdAt,
    }));

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(
      JSON.stringify({
        addresses,
        port,
        urls: addresses.map((a) => `http://${a.address}:${port}`),
        activeRooms,
      }),
    );
    return true;
  }

  return {
    rooms,
    connectPeer,
    handlePeerMessage,
    disconnectPeer,
    handleApiRequest,
  };
}

export function attachLanRelayToHttpServer(httpServer, { getPort } = {}) {
  const manager = createLanRoomManager({
    getPort: () =>
      (typeof getPort === "function" ? getPort() : null) ||
      httpServer.address()?.port ||
      5173,
  });
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const url = req.url || "";
    if (!url.startsWith("/ws-lan")) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws) => {
    manager.connectPeer(ws);

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      manager.handlePeerMessage(ws, msg);
    });

    ws.on("close", () => {
      manager.disconnectPeer(ws);
    });
  });

  return {
    wss,
    rooms: manager.rooms,
    handleApiRequest: manager.handleApiRequest,
  };
}

function handleMessage(ws, msg, rooms, getPort) {
  switch (msg.type) {
    case "ping": {
      sendJson(ws, {
        type: "pong",
        clientTime: msg.clientTime,
        serverTime: Date.now(),
      });
      break;
    }

    case "list_rooms": {
      const list = Array.from(rooms.values()).map((room) => ({
        roomCode: room.roomCode,
        mode: room.mode,
        hostName: room.hostName,
        hasGuest: Boolean(room.guest),
      }));
      sendJson(ws, { type: "rooms_list", rooms: list });
      break;
    }

    case "create_room": {
      leaveCurrentRoom(ws, rooms);
      const roomCode = String(msg.roomCode || "SAJN")
        .trim()
        .toUpperCase()
        .slice(0, 6);
      const mode = msg.mode || "versus";
      const hostName = msg.playerName || "Host Saiyan";

      const room = {
        roomCode,
        mode,
        hostName,
        host: ws,
        guest: null,
        guestName: null,
        createdAt: Date.now(),
      };
      rooms.set(roomCode, room);
      ws.roomCode = roomCode;
      ws.role = "host";
      ws.playerName = hostName;

      const addresses = getLocalLanAddresses();
      const port = (typeof getPort === "function" ? getPort() : null) || 5173;
      sendJson(ws, {
        type: "room_created",
        roomCode,
        mode,
        role: "host",
        lanUrls: addresses.map(
          (a) => `http://${a.address}:${port}/?room=${roomCode}`,
        ),
      });
      break;
    }

    case "join_room": {
      leaveCurrentRoom(ws, rooms);
      const roomCode = String(msg.roomCode || "")
        .trim()
        .toUpperCase();
      let room = rooms.get(roomCode);

      // Auto-select first open room if requested with "AUTO" or empty code
      if (!room && (roomCode === "" || roomCode === "AUTO")) {
        room = Array.from(rooms.values()).find((r) => !r.guest);
      }

      if (!room) {
        sendJson(ws, {
          type: "room_error",
          message: `Room "${roomCode || "LAN"}" not found on this network. Make sure the Host clicked "Host LAN Match".`,
        });
        return;
      }

      if (room.guest && room.guest !== ws && room.guest.readyState === 1) {
        sendJson(ws, {
          type: "room_error",
          message: `Room "${room.roomCode}" already has 2 players.`,
        });
        return;
      }

      room.guest = ws;
      room.guestName = msg.playerName || "Player 2";
      ws.roomCode = room.roomCode;
      ws.role = "guest";
      ws.playerName = room.guestName;

      sendJson(ws, {
        type: "room_joined",
        roomCode: room.roomCode,
        mode: room.mode,
        role: "guest",
        hostName: room.hostName,
        guestName: room.guestName,
      });

      if (room.host) {
        sendJson(room.host, {
          type: "peer_joined",
          roomCode: room.roomCode,
          mode: room.mode,
          guestName: room.guestName,
          peerId: ws.peerId,
        });
      }
      break;
    }

    case "guest_input": {
      const room = rooms.get(ws.roomCode);
      if (room && room.host && room.host !== ws) {
        sendJson(room.host, {
          type: "guest_input",
          seq: msg.seq,
          input: msg.input,
          sentAt: msg.sentAt,
        });
      }
      break;
    }

    case "state_snapshot":
    case "match_start":
    case "match_event":
    case "rematch":
    case "mode_change": {
      const room = rooms.get(ws.roomCode);
      if (!room) return;
      if (msg.type === "mode_change" && msg.mode) {
        room.mode = msg.mode;
      }
      const target = ws === room.host ? room.guest : room.host;
      if (target) {
        sendJson(target, msg);
      }
      break;
    }

    default:
      break;
  }
}

function leaveCurrentRoom(ws, rooms) {
  if (!ws.roomCode) return;
  const room = rooms.get(ws.roomCode);
  ws.roomCode = null;
  if (!room) return;

  if (room.host === ws) {
    if (room.guest) {
      sendJson(room.guest, {
        type: "peer_left",
        role: "host",
        message: "Host left the LAN room.",
      });
      room.guest.roomCode = null;
    }
    rooms.delete(room.roomCode);
  } else if (room.guest === ws) {
    room.guest = null;
    room.guestName = null;
    if (room.host) {
      sendJson(room.host, {
        type: "peer_left",
        role: "guest",
        message: "Player 2 disconnected.",
      });
    }
  }
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

export function tokyoSaiyanLanVitePlugin() {
  return {
    name: "tokyo-saiyan-lan-relay",
    configureServer(server) {
      if (!server.httpServer) return;
      const relay = attachLanRelayToHttpServer(server.httpServer, {
        getPort: () => server.config.server.port || 5173,
      });
      server.middlewares.use((req, res, next) => {
        if (relay.handleApiRequest(req, res)) {
          return;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      if (!server.httpServer) return;
      const relay = attachLanRelayToHttpServer(server.httpServer, {
        getPort: () => server.config.preview.port || 4173,
      });
      server.middlewares.use((req, res, next) => {
        if (relay.handleApiRequest(req, res)) {
          return;
        }
        next();
      });
    },
  };
}
