# OpenMouse Mini-Bridge for Dareu EK75 PRO (USB Wired VID 0x260D / PID 0x0046 MI_03)
# Bypasses Chromium's Windows WebHID FeatCaps=0 filter using native Win32 HidD_SetFeature / HidD_GetFeature.
# Listens on ws://127.0.0.1:17846/v1/hid (exact OpenMouse bridge-hid.ts JSON protocol).

$ErrorActionPreference = "Stop"

$pnp = Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match '^HID\\VID_260D&PID_0046&MI_03' } | Select-Object -First 1
if (-not $pnp) {
  Write-Host "[ERROR] EK75 PRO wired (HID\VID_260D&PID_0046&MI_03) not found on USB." -ForegroundColor Red
  exit 1
}

$hidPath = "\\?\" + ($pnp.InstanceId.ToLower() -replace '\\', '#') + "#{4d1e55b2-f16f-11cf-88cb-001111000030}"
Write-Host "[Bridge] Found EK75 PRO MI_03: $hidPath" -ForegroundColor Green

Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Collections.Generic;

public class DareuMiniBridge {
  const uint GENERIC_READ = 0x80000000;
  const uint GENERIC_WRITE = 0x40000000;
  const uint FILE_SHARE_READ = 1;
  const uint FILE_SHARE_WRITE = 2;
  const uint OPEN_EXISTING = 3;

  [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll")]
  static extern bool CloseHandle(IntPtr h);
  [DllImport("hid.dll", SetLastError = true)]
  static extern bool HidD_SetFeature(IntPtr h, byte[] report, int len);
  [DllImport("hid.dll", SetLastError = true)]
  static extern bool HidD_GetFeature(IntPtr h, byte[] report, int len);

  static IntPtr hidHandle = new IntPtr(-1);
  static string devicePath = "";
  static readonly object hidLock = new object();
  const string DEV_KEY = "dareu-ek75-pro-0046-mi03";
  const long MAX_WS_FRAME_LEN = 65536;

  static bool IsAllowedOrigin(string origin) {
    if (string.IsNullOrEmpty(origin)) return false;
    string o = origin.Trim().ToLowerInvariant();
    return o == "https://control.openmouse.app"
      || o.StartsWith("http://localhost:")
      || o == "http://localhost"
      || o.StartsWith("http://127.0.0.1:")
      || o == "http://127.0.0.1";
  }

  static bool IsDevicePresent() {
    lock (clientOwnerLock) {
      lock (hidLock) {
        IntPtr h = CreateFile(devicePath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) {
          CloseHid();
          activeOwner = null;
          return false;
        }
        CloseHandle(h);
        return true;
      }
    }
  }

  static void EnsureOpen() {
    if (hidHandle != new IntPtr(-1)) return;
    hidHandle = CreateFile(devicePath, GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
    if (hidHandle == new IntPtr(-1)) {
      hidHandle = CreateFile(devicePath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
    }
    if (hidHandle == new IntPtr(-1)) {
      throw new Exception("CreateFile failed err=" + Marshal.GetLastWin32Error());
    }
  }

  static void CloseHid() {
    if (hidHandle != new IntPtr(-1)) {
      CloseHandle(hidHandle);
      hidHandle = new IntPtr(-1);
    }
  }

  static string ReadWsFrame(NetworkStream ns) {
    int b0 = ns.ReadByte();
    if (b0 == -1) return null;
    int opcode = b0 & 0x0f;
    if (opcode == 8) return null; // close
    int b1 = ns.ReadByte();
    if (b1 == -1) return null;
    bool masked = (b1 & 0x80) != 0;
    long len = b1 & 0x7f;
    if (len == 126) {
      int hi = ns.ReadByte(); int lo = ns.ReadByte();
      len = (hi << 8) | lo;
    } else if (len == 127) {
      byte[] ext = new byte[8];
      ReadExact(ns, ext, 8);
      Array.Reverse(ext);
      len = BitConverter.ToInt64(ext, 0);
    }
    byte[] mask = new byte[4];
    if (masked) ReadExact(ns, mask, 4);
    if (len < 0 || len > MAX_WS_FRAME_LEN) throw new InvalidDataException("WebSocket frame too large: " + len);
    byte[] payload = new byte[len];
    ReadExact(ns, payload, (int)len);
    if (masked) {
      for (int i = 0; i < payload.Length; i++) payload[i] ^= mask[i % 4];
    }
    if (opcode == 9) { // ping -> pong
      SendWsFrame(ns, payload, 10);
      return "";
    }
    return Encoding.UTF8.GetString(payload);
  }

  static void ReadExact(NetworkStream ns, byte[] buf, int count) {
    int off = 0;
    while (off < count) {
      int n = ns.Read(buf, off, count - off);
      if (n <= 0) throw new EndOfStreamException();
      off += n;
    }
  }

  static void SendWsFrame(NetworkStream ns, byte[] payload, byte opcode = 1) {
    lock (ns) {
      MemoryStream ms = new MemoryStream();
      ms.WriteByte((byte)(0x80 | opcode));
      if (payload.Length < 126) {
        ms.WriteByte((byte)payload.Length);
      } else if (payload.Length <= 65535) {
        ms.WriteByte(126);
        ms.WriteByte((byte)((payload.Length >> 8) & 0xff));
        ms.WriteByte((byte)(payload.Length & 0xff));
      } else {
        ms.WriteByte(127);
        byte[] ext = BitConverter.GetBytes((long)payload.Length);
        Array.Reverse(ext);
        ms.Write(ext, 0, 8);
      }
      ms.Write(payload, 0, payload.Length);
      byte[] frame = ms.ToArray();
      ns.Write(frame, 0, frame.Length);
      ns.Flush();
    }
  }

  static void SendJson(NetworkStream ns, JavaScriptSerializer ser, object obj) {
    string json = ser.Serialize(obj);
    SendWsFrame(ns, Encoding.UTF8.GetBytes(json));
  }

  static readonly object clientOwnerLock = new object();
  static TcpClient activeOwner = null;

  static string HandleRequest(JavaScriptSerializer ser, Dictionary<string, object> req, TcpClient client) {
    int id = req.ContainsKey("id") ? Convert.ToInt32(req["id"]) : 0;
    string type = req.ContainsKey("type") ? Convert.ToString(req["type"]) : "";
    try {
      if (type == "open") {
        lock (clientOwnerLock) {
          if (activeOwner != null && activeOwner != client && activeOwner.Connected) {
            return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", "Device busy (owned by another tab)." } });
          }
          activeOwner = client;
          try {
            lock (hidLock) { EnsureOpen(); }
          } catch {
            activeOwner = null;
            throw;
          }
        }
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true } });
      }
      if (type == "close") {
        lock (clientOwnerLock) {
          if (activeOwner != null && activeOwner != client) {
            return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", "Device not owned by this client." } });
          }
          if (activeOwner == client) {
            activeOwner = null;
            lock (hidLock) { CloseHid(); }
          }
        }
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true } });
      }
      if (type == "list") {
        var vendorList = new List<int>();
        if (req.ContainsKey("vendorIds") && req["vendorIds"] is System.Collections.IEnumerable) {
          foreach (var v in (System.Collections.IEnumerable)req["vendorIds"]) vendorList.Add(Convert.ToInt32(v));
        }
        var devices = new List<object>();
        if ((vendorList.Count == 0 || vendorList.Contains(0x260D)) && IsDevicePresent()) {
          devices.Add(new Dictionary<string, object> {
            { "key", DEV_KEY },
            { "vendorId", 0x260D },
            { "productId", 0x0046 },
            { "productName", "EK75 PRO (USB Bridge)" },
            { "collections", new object[] {
                new Dictionary<string, object> {
                  { "usagePage", 0x000C },
                  { "usage", 0x0001 },
                  { "featureReports", new object[] { new Dictionary<string, object> { { "reportId", 0 }, { "items", new object[0] } } } },
                  { "inputReports", new object[0] },
                  { "outputReports", new object[0] },
                  { "children", new object[0] }
                }
              }
            }
          });
        }
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true }, { "devices", devices } });
      }
      if (type == "listen" || type == "unlisten") {
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true } });
      }
      if (type == "sendFeatureReport") {
        int reportId = req.ContainsKey("reportId") ? Convert.ToInt32(req["reportId"]) : 0;
        var rawList = new List<byte>();
        rawList.Add((byte)(reportId & 0xff));
        if (req.ContainsKey("data") && req["data"] is System.Collections.IEnumerable) {
          foreach (var b in (System.Collections.IEnumerable)req["data"]) rawList.Add(Convert.ToByte(b));
        }
        byte[] buf = new byte[65];
        int copy = Math.Min(buf.Length, rawList.Count);
        for (int i = 0; i < copy; i++) buf[i] = rawList[i];
        lock (clientOwnerLock) {
          if (activeOwner != client) {
            return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", "Device not owned by this client." } });
          }
          lock (hidLock) {
            EnsureOpen();
            if (!HidD_SetFeature(hidHandle, buf, buf.Length)) {
              int err = Marshal.GetLastWin32Error();
              CloseHid();
              activeOwner = null;
              throw new Exception("HidD_SetFeature failed err=" + err);
            }
          }
        }
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true } });
      }
      if (type == "receiveFeatureReport") {
        int reportId = req.ContainsKey("reportId") ? Convert.ToInt32(req["reportId"]) : 0;
        byte[] buf = new byte[65];
        buf[0] = (byte)(reportId & 0xff);
        lock (clientOwnerLock) {
          if (activeOwner != client) {
            return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", "Device not owned by this client." } });
          }
          lock (hidLock) {
            EnsureOpen();
            if (!HidD_GetFeature(hidHandle, buf, buf.Length)) {
              int err = Marshal.GetLastWin32Error();
              CloseHid();
              activeOwner = null;
              throw new Exception("HidD_GetFeature failed err=" + err);
            }
          }
        }
        var data = new int[64];
        for (int i = 0; i < 64; i++) data[i] = buf[i + 1];
        return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", true }, { "data", data } });
      }
      return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", "Unsupported command: " + type } });
    } catch (Exception ex) {
      return ser.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", false }, { "error", ex.Message } });
    }
  }

  static void HandleClient(TcpClient client) {
    try {
      NetworkStream ns = client.GetStream();
      ns.ReadTimeout = 15000;
      MemoryStream hdrStream = new MemoryStream();
      byte[] chunk = new byte[1024];
      string reqText = "";
      while (hdrStream.Length < 16384) {
        int n = ns.Read(chunk, 0, chunk.Length);
        if (n <= 0) { client.Close(); return; }
        hdrStream.Write(chunk, 0, n);
        reqText = Encoding.UTF8.GetString(hdrStream.ToArray());
        if (reqText.Contains("\r\n\r\n")) break;
      }
      if (!reqText.Contains("\r\n\r\n")) { client.Close(); return; }
      Match origMatch = Regex.Match(reqText, @"(?im)^Origin:\s*(.+?)\r?$");
      string origin = origMatch.Success ? origMatch.Groups[1].Value.Trim() : "";
      Match m = Regex.Match(reqText, @"(?im)^Sec-WebSocket-Key:\s*(.+?)\r?$");
      if (!m.Success) {
        string corsHeader = IsAllowedOrigin(origin) ? "Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\n" : "";
        if (reqText.StartsWith("OPTIONS ")) {
          byte[] pre = Encoding.UTF8.GetBytes("HTTP/1.1 204 No Content\r\n" + corsHeader + "Access-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n\r\n");
          ns.Write(pre, 0, pre.Length);
        } else if (reqText.Contains(" /v1/status")) {
          string body = "{\"ok\":true,\"bridge\":\"dareu-0046-mini\",\"connected\":true}";
          byte[] respStatus = Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\r\n" + corsHeader + "Content-Type: application/json\r\nContent-Length: " + body.Length + "\r\n\r\n" + body);
          ns.Write(respStatus, 0, respStatus.Length);
        } else {
          byte[] bad = Encoding.UTF8.GetBytes("HTTP/1.1 400 Bad Request\r\n" + corsHeader + "\r\n");
          ns.Write(bad, 0, bad.Length);
        }
        client.Close();
        return;
      }
      if (!IsAllowedOrigin(origin)) {
        byte[] forb = Encoding.UTF8.GetBytes("HTTP/1.1 403 Forbidden\r\n\r\n");
        ns.Write(forb, 0, forb.Length);
        client.Close();
        return;
      }
      string swka = m.Groups[1].Value.Trim() + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
      byte[] hash = SHA1.Create().ComputeHash(Encoding.UTF8.GetBytes(swka));
      string resp = "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " + Convert.ToBase64String(hash) + "\r\n\r\n";
      byte[] respBytes = Encoding.UTF8.GetBytes(resp);
      ns.Write(respBytes, 0, respBytes.Length);
      ns.Flush();
      ns.ReadTimeout = Timeout.Infinite;
      Console.WriteLine("[Bridge] Client connected.");
      var ser = new JavaScriptSerializer();
      while (client.Connected) {
        string frame = ReadWsFrame(ns);
        if (frame == null) break;
        if (frame.Length == 0) continue;
        var dict = ser.Deserialize<Dictionary<string, object>>(frame);
        string reply = HandleRequest(ser, dict, client);
        SendWsFrame(ns, Encoding.UTF8.GetBytes(reply));
      }
    } catch (Exception ex) {
      Console.WriteLine("[Bridge] Client closed: " + ex.Message);
    } finally {
      lock (clientOwnerLock) {
        if (activeOwner == client) {
          activeOwner = null;
          lock (hidLock) { CloseHid(); }
        }
      }
      try { client.Close(); } catch {}
    }
  }

  public static void Run(string path) {
    devicePath = path;
    TcpListener server = new TcpListener(IPAddress.Loopback, 17846);
    server.Start();
    Console.WriteLine("[Bridge] Listening on ws://127.0.0.1:17846/v1/hid");
    while (true) {
      TcpClient client = server.AcceptTcpClient();
      Thread t = new Thread(() => HandleClient(client));
      t.IsBackground = true;
      t.Start();
    }
  }
}
"@ -ReferencedAssemblies System.Web.Extensions

[DareuMiniBridge]::Run($hidPath)
