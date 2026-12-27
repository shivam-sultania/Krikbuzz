// Minimal Redis client over a TCP socket (RESP2): enough for PUBLISH and SUBSCRIBE from Durable Objects.
// Every step has a timeout, so a half-open connection fails fast instead of stalling the caller.
import { connect } from "cloudflare:sockets";

import { Parser, encodeCommand, type Reply } from "./redis-protocol";

const TIMEOUT_MS = 3000;

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`Redis ${what} timed out`)), TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
}

export class RedisConnection {
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private parser = new Parser();
  private waiting: ((r: Reply) => void)[] = [];
  // Channels waiting for their SUBSCRIBE confirmation.
  private subscribing = new Map<string, () => void>();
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
    try {
      await withTimeout(socket.opened, "connect");
      if (u.password) {
        const user = decodeURIComponent(u.username), pass = decodeURIComponent(u.password);
        const auth = await conn.command(user ? ["AUTH", user, pass] : ["AUTH", pass]);
        if (auth instanceof Error) throw auth;
      }
    } catch (err) {
      conn.close();
      throw err;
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
          if (Array.isArray(r) && r[0] === "subscribe") {
            this.subscribing.get(String(r[1]))?.();
            this.subscribing.delete(String(r[1]));
            continue;
          }
          const waiter = this.waiting.shift();
          if (waiter) waiter(r);
          else this.onPush?.(r);
        }
      }
    } catch { /* socket error: treated as closed */ }
    this.markClosed();
  }

  private markClosed() {
    if (this.closed && !this.waiting.length && !this.subscribing.size) return;
    this.closed = true;
    for (const w of this.waiting.splice(0)) w(new Error("Redis connection closed"));
    this.subscribing.clear();
    this.onPush?.(new Error("Redis connection closed"));
    this.onPush = undefined; // report the close once
  }

  /** Sends a command and waits for its reply (or fails after the timeout, closing the connection). */
  async command(args: string[]): Promise<Reply> {
    if (this.closed) throw new Error("Redis connection closed");
    const reply = new Promise<Reply>((resolve) => this.waiting.push(resolve));
    try {
      await withTimeout(this.writer.write(encodeCommand(args)), "write");
      return await withTimeout(reply, args[0]);
    } catch (err) {
      this.close();
      throw err;
    }
  }

  /** Subscribes and resolves once Redis confirms every channel; messages then arrive as ["message", channel, payload]. */
  async subscribe(channels: string[]) {
    if (this.closed) throw new Error("Redis connection closed");
    const confirmed = Promise.all(channels.map((c) => new Promise<void>((resolve) => this.subscribing.set(c, resolve))));
    try {
      await withTimeout(this.writer.write(encodeCommand(["SUBSCRIBE", ...channels])), "write");
      await withTimeout(confirmed, "SUBSCRIBE");
    } catch (err) {
      this.close();
      throw err;
    }
  }

  close() {
    this.socket.close().catch(() => {});
    this.markClosed();
  }
}

export const matchChannel = (matchId: string) => `krikbuzz:match:${matchId}`;
