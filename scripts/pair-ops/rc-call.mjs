// 签发一张配对码（pair host 的 WebSocket RPC）。
//
//   node scripts/pair-ops/rc-call.mjs
//
// 配对码 5 分钟有效，写进文件（不打印到终端，避免进日志/对话）。
// 已绑定状态下再签一张码不会顶掉已连设备 —— 第二台设备是作为同一 binding
// 的新增 consumer 接入的（协议 RC_MULTI_DEVICE_PROTOCOL_VERSION = 3 多对多）。
//
// 环境变量：
//   RC_WS          WebSocket 地址，默认 ws://127.0.0.1:2234/
//   RC_ORIGIN      握手用的 Origin，默认 http://127.0.0.1:2234
//   PAIR_CODE_FILE 配对码落盘路径，默认 <MINIMAX_DATA_DIR>/pairing-code.txt
//                  （未设 MINIMAX_DATA_DIR 时落到当前目录）
import { writeFileSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
import WebSocket from "ws";

const URL = process.env.RC_WS ?? "ws://127.0.0.1:2234/";
const ORIGIN = process.env.RC_ORIGIN ?? "http://127.0.0.1:2234";

function call(operation, body, timeoutMs = 45_000) {
  return new Promise((resolveCall, reject) => {
    const ws = new WebSocket(URL, { origin: ORIGIN });
    const requestId = `probe-${Math.random().toString(36).slice(2, 10)}`;
    const timer = setTimeout(() => { ws.close(); reject(new Error(`timeout: ${operation}`)); }, timeoutMs);
    ws.on("open", () => {
      ws.send(JSON.stringify({ protocolVersion: 1, kind: "request", requestId, operation, body }));
    });
    ws.on("message", (raw) => {
      const frame = JSON.parse(String(raw));
      if (frame.requestId !== requestId) return;
      clearTimeout(timer);
      ws.close();
      resolveCall(frame);
    });
    ws.on("error", (e) => { clearTimeout(timer); reject(e); });
    ws.on("close", (code, reason) => {
      clearTimeout(timer);
      reject(new Error(`closed ${code}: ${String(reason)}`));
    });
  });
}

const status = await call("getRemoteControlStatus", {});
console.log("status frame kind:", status.kind, status.code ?? "");
if (status.kind === "error") console.log("  error:", status.message);
else {
  const b = status.body ?? {};
  console.log("  phase:", b.phase, "| pairingCode present:", typeof b.pairingCode === "string");
}

const connect = await call("connectRemoteControl", { requestCode: true });
console.log("connect frame kind:", connect.kind, connect.code ?? "");
if (connect.kind === "error") {
  console.log("  error:", connect.message);
} else {
  const b = connect.body ?? {};
  console.log("  phase:", b.phase, "| expiresIn:", b.expiresIn, "| error:", b.error ?? "(none)");
  if (typeof b.pairingCode === "string") {
    const path = resolve(
      process.env.PAIR_CODE_FILE?.trim() ||
        resolve(process.env.MINIMAX_DATA_DIR?.trim() || ".", "pairing-code.txt"),
    );
    writeFileSync(path, `${b.pairingCode}\n`, { mode: 0o600 });
    chmodSync(path, 0o600);
    console.log("  pairing code written to", path, "(not printed)");
  } else {
    console.log("  no pairing code in the answer");
  }
}
process.exit(0);
