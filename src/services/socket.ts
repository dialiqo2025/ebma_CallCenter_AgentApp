import { io, Socket } from "socket.io-client";

import { getSocketUrl } from "../config/env";
import type { AgentSession } from "../types";

let socket: Socket | null = null;

export function connectAgentSocket(session: AgentSession) {
  if (socket) {
    return socket;
  }

  socket = io(getSocketUrl(), {
    query: {
      token: session.accessToken,
      agent_uuid: session.user?.agent_detail?.uuid,
      browserToken: session.browserToken,
      user_uuid: session.user?.agent_detail?.uuid,
      user_id: session.user?.id,
      agent_id: session.user?.agent_detail?.id,
    },
    auth: {
      token: session.accessToken,
      browserToken: session.browserToken,
    },
    transports: ["websocket", "polling"],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    timeout: 20000,
  });

  return socket;
}

export function disconnectAgentSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
