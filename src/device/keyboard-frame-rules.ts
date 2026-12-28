import type { HidTrafficEntry } from "./hid-diagnostics.ts";
import type { KeyboardClient } from "./keyboard-client.ts";

export type KeyboardFrame = Pick<HidTrafficEntry, "dir" | "reportId" | "bytes">;
export type KeyboardFrameFilter = (frame: KeyboardFrame) => number | readonly [shown: number, masked: number];

export const KEYBOARD_FRAME_RULES: Record<KeyboardClient["family"], () => KeyboardFrameFilter> = {
  via: () => {
    const lengths: Record<number, number> = { 0x01: 3, 0x04: 6, 0x05: 6, 0x0c: 2, 0x0d: 3, 0x0e: 4, 0x0f: 4, 0x11: 2, 0x14: 6, 0x15: 6 };
    const values: Record<number, number> = { 0x01: 6, 0x02: 6, 0x03: 2, 0x04: 6, 0x06: 6 };
    const legacy: Record<number, number> = {
      0x07: 3, 0x08: 3, 0x09: 3, 0x0a: 3, 0x0b: 3, 0x0c: 4, 0x0d: 4, 0x0e: 4, 0x0f: 4, 0x10: 4, 0x11: 4, 0x12: 4, 0x13: 4, 0x14: 4, 0x15: 4, 0x17: 5,
      0x80: 3, 0x81: 3, 0x82: 3, 0x83: 4,
    };
    const lighting: Record<number, number> = { 0x0101: 4, 0x0102: 4, 0x0201: 4, 0x0202: 4, 0x0203: 4, 0x0204: 5, 0x0301: 4, 0x0302: 4, 0x0303: 4, 0x0304: 5 };
    let protocol = 0;
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length !== 32 || (dir !== "OUT" && dir !== "IN")) return 0;
      const [command = 0, first = 0, second = 0, size = 0] = bytes;
      if (dir === "IN" && command === 0x01) protocol = first * 256 + second;
      if (command === 0x02 || command === 0x03) return values[first] ?? 0;
      if (command === 0x12 || command === 0x13) return 4 + Math.min(size, 28);
      if (command >= 0x07 && command <= 0x09) {
        if (dir === "OUT") return Infinity;
        if (command === 0x09 || protocol === 0) return 2;
        return protocol < 11 ? legacy[first] ?? 2 : lighting[first * 256 + second] ?? 3;
      }
      if (command === 0xff) return dir === "IN" ? 1 : 0;
      return lengths[command] ?? 0;
    };
  },

  keychron: () => {
    const via: Record<number, number> = { 0x01: 3, 0x04: 6, 0x05: 6, 0x11: 2 };
    const replies: Record<number, number> = { 0x01: 5, 0x11: 2, 0x13: 2, 0x14: 3, 0x1e: 2, 0x1f: 3, 0x20: 10, 0x21: 2, 0x30: 2, 0x40: 2, 0x41: 2, 0x50: 5 };
    const requests: Record<number, number> = {
      0x01: Infinity, 0x10: Infinity, 0x11: Infinity, 0x12: Infinity, 0x13: 3, 0x14: Infinity, 0x1e: Infinity, 0x1f: Infinity,
      0x20: Infinity, 0x21: Infinity, 0x30: 2, 0x40: Infinity, 0x41: Infinity, 0x50: Infinity,
    };
    let version = 0;
    let nameStart = 0;
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length !== 32 || (dir !== "OUT" && dir !== "IN")) return 0;
      const [command = 0, sub = 0, third = 0, fourth = 0, fifth = 0, sixth = 0] = bytes;
      if (command === 0x12) return 4 + Math.min(fourth, 28);
      if (command === 0xff) return dir === "IN" ? 1 : 0;
      if (command !== 0xa9) return via[command] ?? 0;
      if (dir === "OUT") return requests[sub] ?? 0;
      if (sub === 0x01) version = third;
      if (sub === 0x10) {
        nameStart = fifth + sixth * 256 - 33;
        return version >= 5 ? 9 : version === 4 ? 8 : 6;
      }
      if (sub === 0x12) {
        const end = Math.min(nameStart, version >= 5 ? 515 : version === 4 ? 460 : 400);
        return 6 + Math.max(0, Math.min(end - fourth - fifth * 256, sixth, 26));
      }
      return replies[sub] ?? 0;
    };
  },

  wuque: () => {
    const headers: Record<number, number> = { 0x0403: 3, 0x0701: 4, 0x0702: 4, 0x0703: 3, 0x0704: 3 };
    const lengths: Record<number, number> = {
      0x0101: 6, 0x0102: 17, 0x0103: 6,
      0x0202: 4, 0x0203: 4, 0x0204: 4, 0x020a: 4, 0x020b: 4, 0x020c: 4, 0x020d: 5, 0x020e: 6, 0x0210: 4,
      0x0301: 46, 0x0303: 7, 0x0304: 7, 0x0305: 45, 0x0306: 46,
      0x0401: 27, 0x0402: 27,
      0x0503: 64, 0x0504: 4, 0x0505: 4, 0x0506: 2,
      0x1001: 17, 0x1201: 13, 0x1202: 4,
    };
    const lightingBlocks = [10, 36, 7];
    const advancedKeys = [5, 21, 17, 11, 9, 11, 14, 13];
    const groups = new Set([1, 2, 3, 4, 5, 6, 7, 10, 16, 18]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length < 64 || (dir !== "OUT" && dir !== "IN")) return 0;
      const [group = 0, sub = 0, third = 0, fourth = 0, mode = 0] = bytes;
      const key = group * 256 + sub;
      if (sub === 0xff) return dir === "IN" && groups.has(group) ? 2 : 0;
      const header = headers[key];
      if (header !== undefined) return header;
      let length = lengths[key] ?? 0;
      if (key === 0x0205) length = third === 0 ? 4 + Math.min(fourth, 7) : 4;
      if (key === 0x0208) length = 4 + 4 * Math.min(fourth, 6);
      if (key === 0x0501 || key === 0x0502) length = lightingBlocks[fourth] ?? 4;
      if (key === 0x0601 || key === 0x0602) length = advancedKeys[mode] ?? 5;
      if (key === 0x0a01) length = third === 0 ? 4 : 7;
      return dir === "OUT" && length > 0 ? Infinity : length;
    };
  },

  kochi: () => {
    const modes = new Set([0x21, 0x22, 0x30, 0x31]);
    const productName = [0x4b, 0x4f, 0x43, 0x48, 0x49, 0x36, 0x38, 0x00];
    return ({ dir, reportId, bytes }) => {
      const [start = 0, length = 0, group = 0, , requested = 0, answered = 0] = bytes;
      if (reportId !== 0 || start !== 0x5c) return 0;
      if (dir === "OUT") return length === 3 && group === 0 && (requested === 0x26 || modes.has(requested)) ? 7 : 0;
      if (dir !== "IN" || group !== 0x80) return 0;
      if (modes.has(answered)) return length === 4 && bytes[7] === 0xff ? 8 : 0;
      if (answered !== 0x26 || length < 34) return 0;
      const shown = productName.every((byte, index) => bytes[6 + index] === byte) ? 14 : 6;
      return bytes[3 + length] === 0 ? shown : [shown, 3];
    };
  },

  wooting: () => {
    const fixed: Record<number, number> = { 0x01: 9, 0x04: 5, 0x09: 5, 0x0a: 5, 0x0b: 7, 0x10: 5, 0x13: 10, 0x38: 5, 0x3a: 8 };
    const blobs = new Set([0x11, 0x12, 0x18, 0x23, 0x24, 0x27, 0x29, 0x30, 0x31, 0x32, 0x34, 0x36, 0x39, 0x3d]);
    const headers = new Set([0x03, 0x08, 0x14, 0x17, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x26, 0x2a, 0x2f, 0x33, 0x35, 0x37]);
    const writes = new Set([0x0e, 0x0f, 0x11, 0x15, 0x16, 0x18, 0x19, 0x1d]);
    return ({ dir, reportId, bytes }) => {
      const at = dir === "GET" && reportId !== 0 && bytes[0] === reportId ? 1 : 0;
      const magic = bytes[at];
      if ((magic !== 0xd0 && magic !== 0xd1) || bytes[at + 1] !== 0xda) return 0;
      const command = bytes[at + 2] ?? 0;
      if (dir === "OUT") {
        if (reportId > 6) return 0;
        return writes.has(command) ? Infinity : command === 0x17 ? 4 : 0;
      }
      const size = fixed[command];
      if (size === undefined && !blobs.has(command) && !headers.has(command)) return 0;
      if (dir === "SET") return 7;
      const shared = magic === 0xd1 && (command === 0x11 || command === 0x18);
      if (bytes[at + 3] !== 0x88 || shared || headers.has(command)) return at + 4;
      if (size !== undefined) return at + size;
      const length = bytes[at + 4] ?? 0;
      return at + (magic === 0xd0 ? 5 + length : 6 + length + ((bytes[at + 5] ?? 0) << 8));
    };
  },

  razer: () => {
    const safe = new Set([
      0x0081, 0x0005, 0x0085, 0x0040, 0x00c0, 0x0f04, 0x0f84, 0x0303, 0x0383, 0x0f02, 0x030a, 0x0f03, 0x030b,
      0x0300, 0x0380, 0x020d, 0x028d, 0x0212, 0x0292, 0x021a, 0x029a,
    ]);
    return ({ dir, reportId, bytes }) => {
      if ((dir !== "SET" && dir !== "GET") || reportId !== 0) return 0;
      const command = ((bytes[6] ?? 0) << 8) | (bytes[7] ?? 0);
      if (command === 0x0082) return 8;
      if (!safe.has(command)) return 0;
      return dir === "GET" && bytes[0] !== 2 ? 8 : 8 + Math.min(bytes[5] ?? 0, 80);
    };
  },

  steelseries: () => {
    const full = {
      OUT: new Set([0x3866, 0x3867, 0x1f82, 0x9000, 0x9001, 0x0201, 0x4100, 0xb100, 0xb101, 0xb102, 0xb103, 0xb104]),
      SET: new Set([0x3861, 0x3862, 0x3865, 0x8301, 0x4056, 0x6156, 0x4b00]),
    };
    const headers: Record<number, number> = { 0x0301: 9, 0x3883: 3, 0x1f81: 2 };
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0) return 0;
      const command = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0);
      if (dir === "IN") {
        const end = bytes.indexOf(0, 2);
        const version = String.fromCharCode(...bytes.subarray(2, Math.max(2, end)));
        return command === 0x9000 && bytes.length > 8 && /^\d+(\.\d+)+$/.test(version) ? end : 0;
      }
      if (dir === "GET") {
        const at = bytes[0] === 0 ? 1 : 0;
        return bytes[at] === 0x83 || bytes[at] === 0x38 ? at + 1 : 0;
      }
      if (full[dir].has(command)) return Infinity;
      return dir === "SET" ? headers[command] ?? 0 : 0;
    };
  },

  logitech: () => {
    const replies: Record<number, Record<number, number>> = {
      0x0003: { 0: 1, 1: 9, 2: 0 },
      0x1000: { 0: 3 },
      0x1001: { 0: 3 },
      0x1004: { 0: 2, 1: 3 },
      0x1b04: { 0: 1, 1: 8, 2: 6, 3: 0 },
      0x1b08: { 0: 16, 1: 1, 2: 0, 3: 0, 4: 1, 5: 0 },
      0x1b10: { 0: 1, 1: 16 },
      0x40a0: { 0: 2, 1: 2 },
      0x40a2: { 0: 2, 1: 2 },
      0x40a3: { 0: 4, 1: 4 },
      0x4521: { 0: 1, 1: 1, 2: 1 },
      0x4523: { 0: 0, 1: 1 },
      0x4540: { 0: 1 },
      0x6501: { 0: 16, 1: 1, 2: 0, 6: 2, 7: 2, 8: 0 },
      0x8040: { 0: 7, 1: 2, 2: 0, 3: 1, 4: 0 },
      0x8061: { 1: 2, 2: 1, 3: 0 },
      0x8070: { 0: 5, 1: 5, 2: 8, 3: 0, 14: 12 },
      0x8071: { 0: 8, 1: 16, 3: 10, 5: 3, 7: 7, 8: 2 },
      0x8081: { 0: 16, 1: 0, 6: 3, 7: 0 },
      0x8101: { 0: 9, 6: 3, 12: 0 },
    };
    const features = new Map<number, number>();
    const found = new Map<number, number>();
    const steady = new Map<number, boolean>();
    const isLookup = (head: number): boolean => (head & 0xfff0) === 0;
    const distrust = (head: number): void => {
      if (!isLookup(head)) return;
      found.clear();
      steady.set(head >> 16, false);
    };
    let open: { out: boolean; error: boolean; head: number; value: number } | null = null;
    return ({ dir, reportId, bytes }) => {
      const out = dir === "OUT";
      if ((!out && dir !== "IN") || (reportId !== 0x10 && reportId !== 0x11)) return 0;
      const [device = 0, index = 0, address = 0, first = 0, second = 0] = bytes;
      if (index >= 0x80 && index <= 0x83) {
        if (device !== 0xff) return 0;
        if (index <= 0x81) return address === 0 ? 6 : 0;
        return index === 0x83 && address === 0xb5 && first >= 0x20 && first <= 0x25 ? (out ? 6 : 8) : 0;
      }
      if (!out && reportId === 0x10 && index === 0x41 && device >= 1 && device <= 6 && [0x04, 0x0c, 0x11].includes(address)) return 6;
      const error = !out && (index === 0xff || index === 0x8f);
      if (!out && !error && (address & 15) === 0) return 0;

      const head = (device << 16) | (error ? (address << 8) | first : (index << 8) | address);
      const value = out ? (first << 8) | second : first;
      let answered = false;
      if (!out && !error && isLookup(head)) features.delete((device << 8) | first);
      if (open && open.out !== out && open.head === head) {
        answered = !out;
        const state = steady.get(device);
        if (!error && !open.error && (out ? state === true : state !== false || !isLookup(head))) {
          if (isLookup(head)) found.set((device << 8) | (out ? open.value : value), out ? value : open.value);
          else {
            for (const [key, feature] of found) {
              if (key >> 8 !== device) continue;
              features.set(key, feature);
              found.delete(key);
            }
            steady.set(device, true);
          }
        }
        open = null;
      } else {
        if (open && (out || !open.out)) distrust(open.head);
        if (!out && (open?.out || !steady.get(device))) distrust(head);
        if (out || !open?.out) open = { out, error, head, value };
      }

      if (error) return 5;
      if (index === 0) return address < 0x20 ? (out ? Infinity : 6) : out ? 3 : 0;
      const feature = features.get((device << 8) | index) ?? -1;
      const count = replies[feature]?.[address >> 4];
      if (count === undefined) return out || answered ? 3 : 0;
      if (out && feature !== 0x8081) return Infinity;
      return feature === 0x8071 && address < 0x10 && first === 0xff ? 8 : 3 + count;
    };
  },

  mchose: () => {
    const safe = new Set([
      0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0e, 0xa0, 0xa1,
      0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xb1, 0xee,
    ]);
    const hidden = new Set([0x0c, 0x0d, 0xf1, 0xf2]);
    const documented = new Map([[0x03, 31], [0x04, 6], [0x0e, 6]]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || (dir !== "OUT" && dir !== "IN")) return 0;
      const flag = bytes[0] ?? 0;
      const command = bytes[1] ?? 0;
      const size = bytes[4] ?? 0;
      if (dir === "IN" && [0xa0, 0xa2, 0xfa].includes(flag)) return 1;
      if (flag !== (dir === "OUT" ? 0x55 : 0xaa)) return 0;
      if (hidden.has(command)) return 2;
      if (!safe.has(command) || size > 56) return 0;
      const shown = 8 + Math.min(size, documented.get(command) ?? size);
      return bytes.subarray(shown).some((byte) => byte !== 0) ? [shown, 3] : shown;
    };
  },

  aula: () => {
    const tables = new Set([0x83, 0x03, 0x86, 0x06, 0x92, 0x12, 0x93, 0x13, 0x96, 0x16, 0x99, 0x19]);
    const hidden = new Set([0x85, 0x05, 0x9a, 0x1a, 0x94, 0x98]);
    const settings: [number, number][] = [
      [0x01, 14], [0x06, 14], [0x11, 7], [0x13, 8], [0x15, 7], [0x17, 7], [0x18, 7], [0x19, 7], [0x20, 7],
    ];
    const lengths = new Map<number, number>([
      [0x8200, 10], [0x8201, 12], [0x8202, 8], [0x8204, 8], [0x8206, 7], [0x8208, 7], [0x820f, 6],
      [0x8700, 8], [0x9000, 7], [0x1000, 7],
      [0xfe02, 3], [0xfe05, 4], [0xfe07, 3], [0xfe09, 3], [0xfe0b, 4], [0xfe0e, 4],
    ]);
    for (const [param, length] of settings) lengths.set(0x8400 + param, length).set(0x0400 + param, length);
    const bodyLimit = (body: Uint8Array, dir: string): number => {
      const command = body[0] ?? 0;
      if (hidden.has(command)) return 1;
      const declared = 6 + Math.min(body[5] ?? 0, 56);
      const known = lengths.get(command * 256 + (body[1] ?? 0)) ?? 0;
      const limit = tables.has(command) ? declared : (command & 0x7f) === 0x04 ? Math.min(known, declared) : known;
      return dir === "IN" && command < 0x80 ? Math.min(limit, 6) : limit;
    };
    const open = new Map<string, { seq: number; index: number; limit: number }>();
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0x09 || (dir !== "OUT" && dir !== "IN") || bytes.length < 19) return 0;
      if (bytes[0] === 0x0a) return dir === "IN" && bytes[4] === 0x02 ? 6 : 0;
      if (bytes[0] !== 0x66) return bytes.length < 63 ? 0 : bodyLimit(bytes, dir);
      const [, a = 0, b = 0, c = 0] = bytes;
      const seq = (a >> 7) * 4 + (b >> 7) * 2 + (c >> 7);
      const index = b & 0x7f;
      const length = c & 0x7f;
      const sum = bytes.subarray(0, 4 + length).reduce((total, byte) => total + byte, 0) & 0xff;
      if (length > 14 || bytes[4 + length] !== sum) return 0;
      if (length === 0) return 5;
      const lead = dir === "OUT" ? 1 : 0;
      const last = open.get(dir);
      let limit = 0;
      if (index === 1) {
        if (!lead || bytes[4] === 0x09) limit = bodyLimit(bytes.subarray(4 + lead, 4 + length), dir);
      } else if (last && ((index === last.index + 1 && seq === (last.seq + 1) % 8) || (index === last.index && seq === last.seq))) {
        limit = last.limit;
      }
      open.set(dir, { seq, index, limit });
      if (limit === 0) return 0;
      const visible = Math.min(length, Math.max(0, limit + lead - 14 * (index - 1)));
      return 4 + visible + (visible === length ? 1 : 0);
    };
  },

  "aula-f99pro": () => {
    const reads = new Map([[0x05, 0], [0x4a, 2], [0x44, 14]]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0x13 || (dir !== "OUT" && dir !== "IN") || bytes.length < 19) return 0;
      const sum = bytes.subarray(0, 18).reduce((total, byte) => total + byte, 0x13) & 0xff;
      if (bytes[18] !== sum) return 0;
      const command = (bytes[0] ?? 0) & 0x7f;
      const rejected = (bytes[0] ?? 0) >= 0x80;
      const info = bytes[3] ?? 0;
      const write = info >> 4 !== 0;
      const known = write ? (command === 0x04 ? (dir === "OUT" ? 14 : 0) : undefined) : reads.get(command);
      if (known === undefined) return 0;
      return 4 + (rejected ? 0 : Math.min(info & 0x0f, known));
    };
  },

  "aula-hfd": () => {
    const reads = new Set([0x11, 0x12, 0x13, 0x14, 0x16, 0x17]);
    const writes = new Set([0x21, 0x22, 0x23, 0x24, 0x26, 0x27]);
    const hidden = new Set([0x15, 0x25, 0x18, 0x28]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || (dir !== "OUT" && dir !== "IN")) return 0;
      const magic = bytes[0] ?? 0;
      const command = bytes[1] ?? 0;
      const length = bytes[2] ?? 0;
      if (dir === "IN" && magic === 0xfa) return 1;
      if (magic !== (dir === "OUT" ? 0xaa : 0x55)) return 0;
      if (hidden.has(command)) return 2;
      if (command === 0x10 || (dir === "IN" && writes.has(command))) return 8;
      if (!reads.has(command) && !writes.has(command)) return 0;
      return length <= 56 ? 8 + length : 8;
    };
  },

  glorious: () => {
    const board = new Set([0x01, 0x03, 0x04, 0x07, 0x08, 0x11]);
    const magnetic = new Set([0x04, 0x05, 0x12, 0x13, 0x1a, 0x1d]);
    const eternal = new Set([0x17, 0x1e, 0x23]);
    return ({ dir, reportId, bytes }) => {
      const [a = 0, b = 0, c = 0, d = 0] = bytes;
      if (dir === "SET" && reportId === 7) return a === 0x05 ? 2 : board.has(a) ? Infinity : 0;
      if (dir === "SET" && reportId === 0) return magnetic.has(a) ? Infinity : 0;
      if (dir === "OUT" && reportId === 9) {
        return a === 0x03 || a === 0x10 || (a === 0x04 && eternal.has(b)) ? Infinity : 0;
      }
      if (dir === "IN" && reportId === 4) return a === 0xf1 && b >= 1 && b <= 3 && c >= 1 && c <= 3 ? 3 : 0;
      if (dir === "IN" && reportId === 0) return a === 5 && b === 1 && c < 3 && d < 3 ? 4 : 0;
      return 0;
    };
  },

  redragon: () => {
    const requests = new Set([0x01, 0x02, 0x07, 0x08, 0x0a, 0x0d, 0x0e, 0x18, 0x22, 0x23]);
    const magneticRequests = new Set([0x00, 0x03, 0x04, 0x05, 0x08, 0x09, 0x0a, 0x0c, 0x0d]);
    const magneticReplies = new Map([
      ["1:0", 6], ["2:4", 11], ["4:5", 15], ["2:9", 7], ["2:10", 7],
      ["3:1", 6], ["2:8", 7], ["24:8", 7],
    ]);
    const lengths = new Map([[0x07, 12], [0x08, 12], [0x0e, 22]]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 1 || bytes.length < 63) return 0;
      const [command = 0, first = 0, second = 0, page = 0, size = 0, sub = 0] = bytes;
      if (dir === "OUT") {
        if (command === 0x19) return 5;
        if (command !== 0x21) return requests.has(command) ? Infinity : 0;
        return magneticRequests.has(sub) ? Infinity : sub === 0x02 ? 6 : 0;
      }
      if (dir !== "IN" || first !== 0 || second !== 0) return 0;
      if (command === 0x23) return 3;
      if (command === 0x18 || command === 0x19 || command === 0x22) {
        return bytes.subarray(1).every((byte) => byte === 0) ? Infinity : 1;
      }
      if (size > 58) return 0;
      if (command === 0x0d && page < 2) {
        const body = bytes.subarray(5, 5 + size);
        const end = body.indexOf(0);
        const text = end < 0 ? body : body.subarray(0, end);
        const commas = text.filter((byte) => byte === 0x2c).length;
        return commas === (page === 0 ? 5 : 1) ? 5 + text.length : 5;
      }
      if (page !== 0) return 0;
      if (command === 0x21) return size === 2 && sub === 4 && bytes[8] !== 0 ? 8 : magneticReplies.get(`${size}:${sub}`) ?? 0;
      if (command === 0x01) return 5;
      if (command === 0x02 || command === 0x0a) {
        return size >= 4 && bytes[size + 1] === 0xa5 && bytes[size + 2] === 0x5a ? 5 + size : 0;
      }
      return lengths.get(command) === size ? 5 + size : 0;
    };
  },

  holtek: () => {
    const requests = new Set([0x08, 0x13, 0x21, 0x80, 0x88, 0xa1]);
    const replies = new Map([[0x80, 4], [0x88, 8], [0xa1, 2]]);
    let last = -1;
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0) return 0;
      if (dir === "SET") {
        last = bytes[0] ?? -1;
        return requests.has(last) ? Infinity : 0;
      }
      if (dir !== "GET") return 0;
      const start = bytes[0] === 0 ? 1 : 0;
      const shown = replies.get(last);
      return shown !== undefined && bytes[start] === last ? start + shown : 0;
    };
  },

  ajazz: () => {
    const packets = new Map([
      [0x18, 0], [0x02, 0], [0xf0, 0], [0x72, 0], [0x19, 0],
      [0x13, 1], [0x17, 1], [0x28, 1], [0x11, 9], [0x27, 9], [0x23, 9],
    ]);
    const wireless = new Set([0x05, 0x07, 0x0c, 0x10, 0x12, 0x20]);
    let left = 0;
    let macros = true;
    let synced = false;
    let committed = false;

    const showSet = (bytes: Uint8Array): number => {
      committed = false;
      const strict = bytes[0] === 0x04
        && bytes.every((byte, index) => byte === 0 || index < 3 || index === 8 || index === 9);
      const command = strict ? bytes[1] ?? 0 : 0;
      const uploading = macros && left > 0;
      if (command === 0x15) {
        left = Math.max(left - 1, (bytes[8] ?? 0) | ((bytes[9] ?? 0) << 8));
        macros = true;
        synced = true;
        return uploading ? 0 : 2;
      }
      if (uploading) {
        left -= 1;
        return 0;
      }
      const count = packets.get(command);
      if (count !== undefined && (synced || command === 0x18 || command === 0x19)) {
        if (command === 0x18) macros = false;
        if (command === 0x19) macros = true;
        synced = true;
        left = count;
        committed = command === 0x02 && !macros;
        return macros && count > 0 ? 2 : Infinity;
      }
      if (left > 0) {
        left -= 1;
        return Infinity;
      }
      synced = false;
      return 0;
    };

    const showIn = (bytes: Uint8Array): number => {
      const [command = 0, size = 0, index = 0] = bytes;
      if (command === 0x01 && size === 0x5a && index === 0x02) return 3;
      if (command === 0x09) return 1;
      if (command === 0x05 || command === 0x07 || command === 0x0c) return size === 16 && index === 0 ? 3 : 0;
      if (command === 0x10 || command === 0x12) return index < 21 && size === (index < 20 ? 28 : 16) ? 3 : 0;
      const sum = bytes.subarray(0, 31).reduce((total, byte) => total + byte, 0) & 0xff;
      return command === 0x20 && size === 0 && index === 0 && sum === bytes[31] ? 4 : 0;
    };

    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length > 64) return 0;
      if (dir === "SET") return showSet(bytes);
      if (dir === "GET") return committed && bytes.length === 64 ? 6 : 0;
      if (dir === "IN") return showIn(bytes);
      const command = bytes[0] ?? 0;
      if (command === 0x09) return 1;
      return wireless.has(command) || (command === 0xaa && bytes[1] === 0x23) ? Infinity : 0;
    };
  },

  arbiter: () => {
    const commands = new Set([0, 1, 2, 13, 24, 25, 26, 27, 38, 52, 53]);
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length !== 64 || (dir !== "OUT" && dir !== "IN")) return 0;
      const [header = 0, type = 0, , size = 0] = bytes;
      if (dir === "IN" && header === 0x04 && type === 0xc9) return 2;
      const sum = bytes.reduce((total, byte) => total + byte, 0) & 0xff;
      const command = type & ~0x40;
      if (header !== 0 || sum !== 85 || !commands.has(command)) return 0;
      if (command === 13 || size > 59) return 4;
      if (dir === "OUT") return Infinity;
      if (command === 2) return size >= 8 && bytes.subarray(5, 11).every((byte) => byte === 0) ? 12 : 4;
      return 4 + size;
    };
  },

  attackshark: () => {
    const replies = new Map([[0x8f, 3], [0x80, 3], [0x85, 2], [0x87, 8], [0x91, 3], [0x92, 9], [0x9d, 2]]);
    const requests = new Set([...replies.keys(), 0x89, 0x07, 0x1c, 0x1e]);
    const privateReads = new Set([0x8b, 0x9c, 0x9e]);
    const columns = new Set([0, 1, 2, 3, 6, 7]);
    let last = -1;
    let clean = false;
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length > 64) return 0;
      const [command = 0, second = 0, third = 0] = bytes;
      if (dir === "SET") {
        const magnetism = columns.has(second) && (command === 0x65 || (command === 0xe5 && third === 1));
        const harmless = magnetism || requests.has(command);
        if (!harmless) clean = false;
        last = command;
        if (command === 0x16) return 2;
        if (command === 0x89 && !clean) return 1;
        return harmless || privateReads.has(command) ? Infinity : 0;
      }
      const shown = replies.get(last);
      if (dir !== "GET" || shown === undefined) return 0;
      const identified = last === 0x8f && second === 0xba && third === 0x05;
      clean = command === last && (identified || (clean && last !== 0x8f));
      if (!clean) return 0;
      return last === 0x91 && second !== 0 ? 1 : shown;
    };
  },

  "attackshark-r82": () => {
    const models = new Set([2844, 2902]);
    const isTravelPage = (bytes: Uint8Array): boolean => bytes.every((byte, index) => index % 2 === 0 || byte < 4);
    const isKeymapPage = (bytes: Uint8Array): boolean => bytes.every((byte, index) => {
      const kind = bytes[index & ~3] ?? 0;
      const column = index & 3;
      if (column === 0) return byte < 16;
      if (column === 3) return kind === 0 ? byte === 0 : byte < 16;
      return column === 2 || kind === 0 || byte < 128;
    });
    let last = -1;
    let clean = false;
    return ({ dir, reportId, bytes }) => {
      if (reportId !== 0 || bytes.length > 64) return 0;
      const [command = 0, second = 0, third = 0] = bytes;
      if (dir === "SET") {
        const magnetic = second < 2 && (command === 0x65 || (command === 0xe5 && third === 1));
        const harmless = magnetic || command === 0x8f || command === 0x84 || command === 0x8a;
        if (!harmless) clean = false;
        last = command;
        return harmless ? Infinity : 0;
      }
      if (dir !== "GET") return 0;
      if (last === 0x8a || last === 0xe5) {
        return clean && (last === 0x8a ? isKeymapPage(bytes) : isTravelPage(bytes)) ? Infinity : 0;
      }
      const sum = bytes.subarray(0, 8).reduce((total, byte) => total + byte, 0) & 0xff;
      clean = command === last
        && (last === 0x8f ? models.has(second + third * 256) : last === 0x84 && second < 4 && sum === 0xff);
      if (!clean) return 0;
      if (last === 0x84) return 2;
      return bytes.subarray(3, 7).every((byte) => byte === 0) ? 9 : 3;
    };
  },

  dareu: () => {
    const classes = new Set([0, 1, 3, 5, 6, 7]);
    return ({ reportId, bytes }) => {
      if (reportId !== 0 || bytes.length < 6) return 0;
      const cmdClass = bytes[2] ?? -1;
      if (!classes.has(cmdClass)) return 0;
      const cmd = (bytes[3] ?? 0) & 0x7f;
      // Mask serial number (0/2) and macro name/memory (6/4, 6/5) payloads; show header only.
      if ((cmdClass === 0 && cmd === 2) || (cmdClass === 6 && (cmd === 4 || cmd === 5))) {
        return 6;
      }
      return 6;
    };
  },
};
