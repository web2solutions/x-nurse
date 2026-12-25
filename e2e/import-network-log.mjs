// Test-only network log for 008/AC-018.1. The food import CLI is preloaded with
// this file so every outbound connect and fetch of the run is written to disk.
import { appendFileSync } from 'node:fs';
import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';

const logFile = process.env.E2E_IMPORT_NETWORK_LOG;

function record(kind, detail) {
  if (!logFile) {
    return;
  }
  appendFileSync(logFile, `${kind} ${detail}\n`);
}

function hostOf(value) {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object') {
    if (typeof value.host === 'string') {
      return `${value.host}:${value.port ?? ''}`;
    }
    if (typeof value.path === 'string') {
      return value.path;
    }
  }
  return String(value);
}

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function patchedConnect(...args) {
  record('connect', hostOf(args[0]));
  return connect.apply(this, args);
};

const tlsConnect = tls.connect;
tls.connect = function patchedTls(...args) {
  record('tls', hostOf(args[0]));
  return tlsConnect.apply(this, args);
};

const lookup = dns.lookup;
dns.lookup = function patchedLookup(hostname, ...rest) {
  record('dns', String(hostname));
  return lookup.call(this, hostname, ...rest);
};

if (typeof globalThis.fetch === 'function') {
  const fetchImpl = globalThis.fetch;
  globalThis.fetch = function patchedFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    record('fetch', url);
    return fetchImpl.call(this, input, init);
  };
}
