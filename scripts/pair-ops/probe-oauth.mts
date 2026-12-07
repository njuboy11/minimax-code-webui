// 只读探针：pair 宿主的 OAuth 凭据还能不能拿到 access token。
//
//   TSX_TSCONFIG_PATH=<repo>/tsconfig.standalone.json \
//   MINIMAX_DATA_DIR=<dataDir> \
//   node --import tsx/esm scripts/pair-ops/probe-oauth.mts
//
// 只打印 token 长度与过期时间，不打印 token 本身。
const core = await import("@mavis/oauth-core");
const {
  MCodeOAuthCore, createAuthNamespace, migrateLegacyAuthNamespace,
  HttpOAuthClient, resolveMCodeOAuthEndpointConfig, MCODE_OAUTH_SCOPES,
} = core as any;
const store = await import("../../packages/oauth-core/src/credential-store/factory.ts");

const buildEnv = "prod", region = "cn";
const dataDir = process.env.MINIMAX_DATA_DIR?.trim() || "/root/mcode-lab-data";
if (!process.env.MINIMAX_DATA_DIR?.trim()) {
  console.log(`[warn] 未设 MINIMAX_DATA_DIR，退回默认 ${dataDir}`);
}
const ns = createAuthNamespace({ dataDir, buildEnv, region });
console.log("namespaceHome:", ns.namespaceHome);
const oauth = new MCodeOAuthCore({
  namespace: ns,
  credentialStore: store.createCredentialStore({ authHome: ns.namespaceHome }),
  oauthClient: new HttpOAuthClient(resolveMCodeOAuthEndpointConfig(process.env, { buildEnv, region })),
  initialize: () => migrateLegacyAuthNamespace(ns),
});
try {
  const lease = await oauth.getAccessToken({ requiredScopes: [...MCODE_OAUTH_SCOPES], minValidityMs: 30_000 });
  console.log("OK lease: accessToken length", String(lease.accessToken ?? "").length, "expiresAtMs", lease.expiresAtMs);
} catch (e) {
  console.log("THREW:", (e as Error).name, "-", (e as Error).message);
}
process.exit(0);
