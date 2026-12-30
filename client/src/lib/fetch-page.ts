import { lookup } from "dns";
import http from "http";
import https from "https";
import { BlockList, LookupFunction, isIP } from "net";
import { createBrotliDecompress, createGunzip } from "zlib";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;

// Addresses that aren't on the public internet. The link comes from a user, so without this the
// server could be made to fetch its own internal services.
const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, prefix, "ipv4");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
// Ranges inside 2000::/3 that wrap an IPv4 address or aren't routed
for (const [net, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) {
  blocked.addSubnet(net, prefix, "ipv6");
}

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

// Checked as the connection is made, so a name can't resolve differently between check and use
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new Error("Address not allowed"), "", 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

function request(url: URL, signal: AbortSignal): Promise<{ redirect: string } | { html: string }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(
      url,
      {
        lookup: publicLookup,
        signal,
        headers: {
          accept: "text/html",
          "accept-encoding": "gzip, br",
          "user-agent": "Mozilla/5.0 (compatible; RecipeImporter/1.0)",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return resolve({ redirect: res.headers.location });
        }
        if (status !== 200) {
          res.destroy();
          return reject(new Error(`Page answered ${status}`));
        }
        const encoding = res.headers["content-encoding"];
        const body =
          encoding === "gzip" ? res.pipe(createGunzip()) : encoding === "br" ? res.pipe(createBrotliDecompress()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        body.on("data", (chunk: Buffer) => {
          size += chunk.length; // counted after unpacking, so a small file can't expand without limit
          if (size > MAX_BYTES) {
            res.destroy();
            body.destroy();
            return reject(new Error("Page too large"));
          }
          chunks.push(chunk);
        });
        body.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
        body.on("error", reject);
        res.on("error", reject);
      }
    );
    req.on("error", reject);
  });
}

/** Fetches a public web page's HTML. Throws if the address isn't public or the page can't be read. */
export async function fetchPage(link: string): Promise<{ html: string; url: string }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(link);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const allowed =
      ["http:", "https:"].includes(url.protocol) &&
      url.port === "" &&
      !url.username &&
      (isIP(host) === 0 || isPublicAddress(host)); // an address in the link skips the lookup above
    if (!allowed) throw new Error("Address not allowed");
    const result = await request(url, signal);
    if ("html" in result) return { html: result.html, url: url.href };
    url = new URL(result.redirect, url);
  }
  throw new Error("Too many redirects");
}
