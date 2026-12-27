// Redis wire protocol (RESP2): command encoding and an incremental reply parser. No Cloudflare imports, so it is unit-testable.

export type Reply = string | number | null | Reply[] | Error;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function encodeCommand(args: string[]): Uint8Array {
  let out = `*${args.length}\r\n`;
  for (const a of args) out += `$${enc.encode(a).length}\r\n${a}\r\n`;
  return enc.encode(out);
}

/** Incremental RESP parser: feed bytes, take complete replies. */
export class Parser {
  private buf = new Uint8Array(0);

  push(chunk: Uint8Array) {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;
  }

  /** Returns the next complete reply, or undefined if more bytes are needed. */
  take(): Reply | undefined {
    const r = this.parse(0);
    if (!r) return undefined;
    this.buf = this.buf.slice(r.end);
    return r.value;
  }

  private line(at: number): { text: string; end: number } | null {
    for (let i = at; i + 1 < this.buf.length; i++) {
      if (this.buf[i] === 13 && this.buf[i + 1] === 10) return { text: dec.decode(this.buf.subarray(at, i)), end: i + 2 };
    }
    return null;
  }

  private parse(at: number): { value: Reply; end: number } | null {
    const l = this.line(at);
    if (!l) return null;
    const type = l.text[0], rest = l.text.slice(1);
    switch (type) {
      case "+": return { value: rest, end: l.end };
      case "-": return { value: new Error(rest), end: l.end };
      case ":": return { value: Number(rest), end: l.end };
      case "$": {
        const n = Number(rest);
        if (n < 0) return { value: null, end: l.end };
        if (this.buf.length < l.end + n + 2) return null;
        return { value: dec.decode(this.buf.subarray(l.end, l.end + n)), end: l.end + n + 2 };
      }
      case "*": {
        const n = Number(rest);
        if (n < 0) return { value: null, end: l.end };
        const items: Reply[] = [];
        let end = l.end;
        for (let i = 0; i < n; i++) {
          const item = this.parse(end);
          if (!item) return null;
          items.push(item.value);
          end = item.end;
        }
        return { value: items, end };
      }
      default: throw new Error(`Unexpected Redis reply: ${l.text}`);
    }
  }
}
