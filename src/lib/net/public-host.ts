import "server-only";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { Readable } from "node:stream";
import { isPublicAddress } from "./address";

// Requests to servers the agent named (iCal links, CalDAV servers). The host is
// resolved and checked once, then connected to by that very address, so a DNS
// answer that changes in between (DNS rebinding) can't point us inward. TLS
// SNI, the certificate check and the Host header still use the host name.

/** The host isn't on the public internet (or doesn't exist); the message is agent-facing. */
export class PublicHostError extends Error {}
/** Connection failed, timed out, or broke off mid-body. */
export class PublicRequestFailed extends Error {}
/** The body went over the caller's byte cap (counted after decompression). */
export class PublicResponseTooLarge extends Error {}

/** The host's checked address: every address it resolves to must be public. */
async function publicAddress(hostname: string): Promise<{ address: string; family: number }> {
  const host = hostname.replace(/^\[|\]$/g, "");
  let addresses;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new PublicHostError(`A(z) ${host} szerver nem található.`);
  }
  if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) throw new PublicHostError(`A(z) ${host} nem nyilvános szerver.`);
  return addresses[0];
}

export type PublicResponse = { status: number; location: string | null; body: Buffer };

/**
 * One request (no redirect following: the caller re-calls with the Location,
 * which is checked afresh). The body is read only for non-redirects, capped at
 * `maxBytes`.
 */
export async function publicRequest(
  url: URL,
  init: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs: number; maxBytes: number },
): Promise<PublicResponse> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new PublicRequestFailed("unsupported protocol");
  const pinned = await publicAddress(url.hostname);
  const pinnedLookup: LookupFunction = (_host, options, callback) => {
    if (options.all) callback(null, [pinned]);
    else callback(null, pinned.address, pinned.family);
  };
  const send = url.protocol === "https:" ? https.request : http.request;
  const signal = AbortSignal.timeout(init.timeoutMs);

  return new Promise<PublicResponse>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(error);
    };
    const req = send(
      url,
      {
        method: init.method ?? "GET",
        headers: { ...init.headers, "Accept-Encoding": "gzip, deflate, br", ...(init.body != null ? { "Content-Length": String(Buffer.byteLength(init.body)) } : {}) },
        lookup: pinnedLookup,
        signal,
        // No pooling: a kept-alive socket would skip the per-request check.
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          settled = true;
          resolve({ status, location, body: Buffer.alloc(0) });
          req.destroy();
          return;
        }
        const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
        let stream: Readable = res;
        if (encoding === "gzip" || encoding === "x-gzip") stream = res.pipe(createGunzip());
        else if (encoding === "deflate") stream = res.pipe(createInflate());
        else if (encoding === "br") stream = res.pipe(createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.byteLength;
          if (size > init.maxBytes) {
            stream.destroy();
            fail(new PublicResponseTooLarge("response too large"));
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({ status, location, body: Buffer.concat(chunks) });
        });
        stream.on("error", () => fail(new PublicRequestFailed("response failed")));
        res.on("error", () => fail(new PublicRequestFailed("response failed")));
        res.on("aborted", () => fail(new PublicRequestFailed("response aborted")));
      },
    );
    req.on("error", () => fail(new PublicRequestFailed("request failed")));
    if (init.body != null) req.end(init.body);
    else req.end();
  });
}
