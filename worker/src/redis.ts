// Minimal Redis client over a TCP socket (RESP2): enough for PUBLISH and SUBSCRIBE from Durable Objects.
import { connect } from "cloudflare:sockets";

import { Parser, encodeCommand, type Reply } from "./redis-protocol";

export class RedisConnection {
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private parser = new Parser();
  private waiting: ((r: Reply) => void)[] = [];
  closed = false;

  private constructor(private socket: Socket, private onPush?: (r: Reply) => void) {
    this.writer = socket.writable.getWriter();
    this.readLoop();
  }

  /** Opens and authenticates a connection from a redis:// or rediss:// URL. */
  static async open(url: string, onPush?: (r: Reply) => void): Promise<RedisConnection> {
    const u = new URL(url);
    const socket = connect(
      { hostname: u.hostname, port: Number(u.port || 6379) },
      { secureTransport: u.protocol === "rediss:" ? "on" : "off", allowHalfOpen: false },
    );
    const conn = new RedisConnection(socket, onPush);
    if (u.password) {
      const auth = await conn.command(u.username ? ["AUTH", decodeURIComponent(u.username), decodeURIComponent(u.password)] : ["AUTH", decodeURIComponent(u.password)]);
      if (auth instanceof Error) { conn.close(); throw auth; }
    }
    return conn;
  }

  private async readLoop() {
    const reader = this.socket.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        this.parser.push(value);
        for (let r = this.parser.take(); r !== undefined; r = this.parser.take()) {
          const waiter = this.waiting.shift();
          if (waiter) waiter(r);
          else this.onPush?.(r);
        }
      }
    } catch { /* socket error: treated as closed */ }
    this.closed = true;
    for (const w of this.waiting.splice(0)) w(new Error("Redis connection closed"));
    this.onPush?.(new Error("Redis connection closed"));
  }

  /** Sends a command and waits for its reply. */
  async command(args: string[]): Promise<Reply> {
    if (this.closed) throw new Error("Redis connection closed");
    const reply = new Promise<Reply>((resolve) => this.waiting.push(resolve));
    await this.writer.write(encodeCommand(args));
    return reply;
  }

  /** Subscribes; afterwards every message arrives through onPush as ["message", channel, payload]. */
  async subscribe(channels: string[]) {
    if (this.closed) throw new Error("Redis connection closed");
    // Confirmations come back as pushes too; they're ["subscribe", channel, count].
    await this.writer.write(encodeCommand(["SUBSCRIBE", ...channels]));
  }

  close() {
    this.closed = true;
    this.socket.close().catch(() => {});
  }
}

export const matchChannel = (matchId: string) => `krikbuzz:match:${matchId}`;
