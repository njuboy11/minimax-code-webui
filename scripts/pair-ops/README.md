# pair 宿主运维脚本

pair 宿主（`scripts/run-webui-server.mjs` 起的那台）没有 UI，下面这几个脚本是给它做日常运维用的。
原先它们躺在 `njuboy11/minimax-code-pair-patches` 的 `overlay/` 里，2026-12-07 搬进本仓统一维护。

## 脚本

| 脚本 | 干什么 | 写不写东西 |
|---|---|---|
| `rc-call.mjs` | 签发一张配对码（5 分钟有效），落盘不打印 | 写 `<dataDir>/pairing-code.txt` |
| `probe-models.mts` | 看宿主此刻的模型目录答什么 | 只读 |
| `probe-oauth.mts` | 看 OAuth 凭据还能不能拿到 access token | 只读（只打印 token 长度） |
| `pair-auth-recover.mts` | 凭据急救：`refresh` 强制续期 / `login` 设备码重新登录 | **写凭据** |

## 怎么跑

三个 `.mts` 走 tsx，需要指对 tsconfig：

```bash
TSX_TSCONFIG_PATH="$PWD/tsconfig.standalone.json" \
MINIMAX_DATA_DIR=/root/mcode-lab-data \
node --import tsx/esm scripts/pair-ops/probe-models.mts
```

`rc-call.mjs` 是纯 JS，直接跑（`ws` 从仓库根的 `node_modules` 解析，所以要在仓库里跑）：

```bash
MINIMAX_DATA_DIR=/root/mcode-lab-data node scripts/pair-ops/rc-call.mjs
```

## 注意事项

- **`MINIMAX_DATA_DIR` 的路径不能换。** 凭据记录的键是 `sha256(<dataDir>/auth + "\0" + clientId)` base64url，换路径就读不到 `auth.json`，只能重新登录。
- **`pair-auth-recover.mts` 跑之前先停 `pair-host.service`**（凭据文件库有跨进程锁），跑完再起。
- **签发新配对码不会顶掉已连设备。** 第二台设备是作为同一 binding 的新增 consumer 接入的（协议多对多）。日志里出现的
  `pump crashed session=…: session stream ended before its terminal event` 是多设备同订一会话时的噪声，不是故障。
- **401 的根因通常是"共用登录会话"**：宿主和另一台 webui 共用同一个 `loginEpoch` 时，谁续期谁就把对方的 access token 作废，
  而宿主看本地 `expiresAtMs` 还早、不会去续期 → 一直 401 → WS 一断就再也连不回来。`login` 模式给宿主一份独立登录会话，是根治办法。
