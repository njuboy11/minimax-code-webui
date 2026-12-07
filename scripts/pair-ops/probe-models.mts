// 只读探针：pair 宿主此刻的模型目录答什么。
//
//   TSX_TSCONFIG_PATH=<repo>/tsconfig.standalone.json \
//   MINIMAX_DATA_DIR=<dataDir> \
//   node --import tsx/esm scripts/pair-ops/probe-models.mts
//
// 不写任何东西，只读 config.yaml 与本地目录。
import { getConfig } from "@mavis/config";
import { listLocalRuntimeModels } from "../../packages/local-runtime-v2/src/service/model-system/index.js";

const config = getConfig();
const models = listLocalRuntimeModels(config);
console.log("defaultModel:", config.defaultModel ?? "(none)");
console.log("count:", models.length);
for (const model of models) {
  console.log(
    `  ${model.providerId}/${model.modelId} kind=${model.providerKind} selected=${model.selected} display=${model.displayName}`,
  );
}
