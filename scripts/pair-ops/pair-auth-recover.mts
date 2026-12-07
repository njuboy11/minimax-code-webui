// pair 宿主的凭据急救脚本：强制续期，或走设备码重新登录。
//
// 为什么需要它：pair 宿主的凭据如果是从另一台机器上 webui 的 ~/.minimax 拷过来改键的，
// 两套系统就共用同一个登录会话（同一个 loginEpoch）。谁续期谁就把对方的
// access token 作废，而 pair 宿主本地看 expiresAtMs 还有十几个小时、不会去续期，
// 于是 /desktop/bindings 一直 401 —— 一旦 WS 断了就再也连不回来。
//
//   TSX_TSCONFIG_PATH=<repo>/tsconfig.standalone.json \
//   MINIMAX_DATA_DIR=<dataDir> \
//   node --import tsx/esm scripts/pair-ops/pair-auth-recover.mts refresh   # 用现有 refresh token 强制续期
//   ...                                                        login     # 设备码重新登录（独立登录会话）
//
// 运行前先停 pair-host.service（文件库有跨进程锁），跑完再起。
import {
  createAuthNamespace,
  createCredentialStore,
  HttpOAuthClient,
  MCodeOAuthCore,
  MCODE_OAUTH_SCOPES,
  migrateLegacyAuthNamespace,
  resolveMCodeOAuthEndpointConfig,
} from "../../packages/oauth-core/src/index.js";

const dataDir = process.env.MINIMAX_DATA_DIR?.trim() || "/root/mcode-lab-data";
if (!process.env.MINIMAX_DATA_DIR?.trim()) {
  console.log(`[warn] 未设 MINIMAX_DATA_DIR，退回默认 ${dataDir}`);
}
const buildEnv = "prod" as const;
const region = "cn" as const;
const mode = process.argv[2] ?? "refresh";

const namespace = createAuthNamespace({ dataDir, buildEnv, region });
const core = new MCodeOAuthCore({
  namespace,
  credentialStore: createCredentialStore({ authHome: namespace.namespaceHome }),
  oauthClient: new HttpOAuthClient(
    resolveMCodeOAuthEndpointConfig(process.env, { buildEnv, region }),
  ),
  initialize: () => migrateLegacyAuthNamespace(namespace),
});

if (mode === "refresh") {
  // minValidityMs 给一个不可能满足的值，强制走一次真正的网络续期。
  const lease = await core.getAccessToken({
    requiredScopes: [...MCODE_OAUTH_SCOPES],
    minValidityMs: 30 * 24 * 3600 * 1000,
  });
  console.log(
    `[recover] 续期成功 expiresAtMs=${lease.expiresAtMs} 剩余分钟=${Math.round(
      (lease.expiresAtMs - Date.now()) / 60000,
    )}`,
  );
} else if (mode === "login") {
  const result = await core.login({
    onDeviceAuthorization: (prompt) => {
      console.log("[recover] 请在浏览器里授权：");
      console.log(`  打开: ${prompt.verificationUriComplete ?? prompt.verificationUri}`);
      console.log(`  输入码: ${prompt.userCode}（${prompt.expiresInSec} 秒内有效）`);
    },
  });
  console.log(`[recover] 登录成功 generation=${result.generation}`);
} else {
  console.error("用法: pair-auth-recover.mts refresh|login");
  process.exit(2);
}
