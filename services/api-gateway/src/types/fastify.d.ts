import type { User } from "@prisma/client";
import type { Server } from "socket.io";

declare module "fastify" {
  interface FastifyRequest {
    /** Заполняется middleware `authenticate`/`tryAuthenticate`. */
    user?: User;
  }

  interface FastifyInstance {
    /** Socket.io Server (декорируется плагином fastify-socket.io). */
    io: Server;
  }
}

export {};
