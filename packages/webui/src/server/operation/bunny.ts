/**
 * The Bunny (AI Chief) surfaces, as their own narrow operations.
 *
 * Bunny is a built-in agent, so a Session created with that agent name is its
 * main conversation; everything here hangs off that root. The operations are
 * narrow on purpose: a read takes no body, and a write takes exactly the fields
 * it changes, so a host cannot smuggle a second write through one of them.
 *
 * The runtime owns the semantics — an empty `presetId` clears the preset but
 * keeps the task model, a `null` task model clears the override — and this file
 * only checks that a body is the shape the runtime can be asked about.
 */

import type { WebuiOperation, WebuiOperationValidation } from "./operation-contract.js";
import { invalidBody, requireNonEmptyString, requireRecord } from "./operation-contract.js";
import { validateOptionalObjectBody } from "./common.js";
import {
  APPLY_BUNNY_MODEL_PRESET_OPERATION_NAME,
  CHANGE_BUNNY_TASK_MODEL_OPERATION_NAME,
  CREATE_BUNNY_SPACE_OPERATION_NAME,
  GET_BUNNY_MODEL_PLANS_OPERATION_NAME,
  GET_BUNNY_ROOT_OPERATION_NAME,
  GET_BUNNY_SPACE_OPERATION_NAME,
  GET_BUNNY_PINNED_SPACES_OPERATION_NAME,
  GET_BUNNY_VIEW_STATE_OPERATION_NAME,
  LIST_BUNNY_ASSIGNMENTS_OPERATION_NAME,
  LIST_BUNNY_SPACES_OPERATION_NAME,
  REPORT_BUNNY_VIEW_STATE_OPERATION_NAME,
  SET_BUNNY_PINNED_SPACES_OPERATION_NAME,
  UPDATE_BUNNY_SPACE_OPERATION_NAME,
} from "../../shared/operation-names.js";
import type {
  WebuiBunnyAssignment,
  WebuiBunnyModelPlans,
  WebuiBunnyModelRef,
  WebuiBunnyRoot,
  WebuiBunnySpace,
  WebuiBunnySpaceDetail,
  WebuiBunnySpaceInput,
  WebuiBunnyViewState,
} from "../../shared/contracts/bunny.js";

/**
 * A read that takes nothing. An object body is tolerated and ignored, the way
 * the other body-less operations do it, so a client that always sends `{}` is
 * not refused; anything that is not an object is.
 */
function noBody(operation: string) {
  return (body: unknown): WebuiOperationValidation<undefined> =>
    body === undefined || (body !== null && typeof body === "object" && !Array.isArray(body))
      ? { ok: true, body: undefined }
      : invalidBody(`${operation} does not take a body`);
}

function optionalString(
  operation: string,
  record: Record<string, unknown>,
  key: string,
): string | undefined | ValidationFailure {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") return invalidBody(`${operation} ${key} must be a string`);
  return value;
}

type ValidationFailure = ReturnType<typeof invalidBody>;

/** A model reference: provider and model are required, the rest is the runtime's own. */
function readModelRef(
  operation: string,
  value: unknown,
): WebuiBunnyModelRef | ValidationFailure {
  const record = requireRecord(operation, value);
  if (!record.ok) return record;
  const providerId = requireNonEmptyString(operation, record.body, "providerId");
  if (typeof providerId !== "string") return providerId;
  const modelId = requireNonEmptyString(operation, record.body, "modelId");
  if (typeof modelId !== "string") return modelId;
  const variant = optionalString(operation, record.body, "variant");
  if (variant !== undefined && typeof variant !== "string") return variant;
  const effort = optionalString(operation, record.body, "effort");
  if (effort !== undefined && typeof effort !== "string") return effort;
  const contextLimit = record.body.contextLimit;
  if (contextLimit !== undefined && typeof contextLimit !== "number")
    return invalidBody(`${operation} contextLimit must be a number`);
  return {
    providerId,
    modelId,
    ...(variant !== undefined ? { variant } : {}),
    ...(effort !== undefined ? { effort } : {}),
    ...(typeof contextLimit === "number" ? { contextLimit } : {}),
  };
}

export const getBunnyRootOperation: WebuiOperation<undefined, WebuiBunnyRoot> = {
  name: GET_BUNNY_ROOT_OPERATION_NAME,
  validate: noBody(GET_BUNNY_ROOT_OPERATION_NAME),
};

export const listBunnySpacesOperation: WebuiOperation<undefined, readonly WebuiBunnySpace[]> = {
  name: LIST_BUNNY_SPACES_OPERATION_NAME,
  validate: noBody(LIST_BUNNY_SPACES_OPERATION_NAME),
};

export const listBunnyAssignmentsOperation: WebuiOperation<
  { readonly agentName?: string; readonly limit?: number },
  readonly WebuiBunnyAssignment[]
> = {
  name: LIST_BUNNY_ASSIGNMENTS_OPERATION_NAME,
  validate: (body) => {
    const value = validateOptionalObjectBody(LIST_BUNNY_ASSIGNMENTS_OPERATION_NAME, body);
    if (!value.ok) return value;
    const agentName = optionalString(
      LIST_BUNNY_ASSIGNMENTS_OPERATION_NAME,
      value.body,
      "agentName",
    );
    if (agentName !== undefined && typeof agentName !== "string") return agentName;
    const limit = value.body.limit;
    if (limit !== undefined && (typeof limit !== "number" || !Number.isInteger(limit) || limit <= 0))
      return invalidBody(
        `${LIST_BUNNY_ASSIGNMENTS_OPERATION_NAME} limit must be a positive integer`,
      );
    return {
      ok: true,
      body: {
        ...(agentName !== undefined ? { agentName } : {}),
        ...(typeof limit === "number" ? { limit } : {}),
      },
    };
  },
};

export const getBunnySpaceOperation: WebuiOperation<
  { readonly spaceId: string },
  WebuiBunnySpaceDetail
> = {
  name: GET_BUNNY_SPACE_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(GET_BUNNY_SPACE_OPERATION_NAME, body);
    if (!record.ok) return record;
    const spaceId = requireNonEmptyString(
      GET_BUNNY_SPACE_OPERATION_NAME,
      record.body,
      "spaceId",
    );
    if (typeof spaceId !== "string") return spaceId;
    return { ok: true, body: { spaceId } };
  },
};

export const getBunnyViewStateOperation: WebuiOperation<
  undefined,
  WebuiBunnyViewState | undefined
> = {
  name: GET_BUNNY_VIEW_STATE_OPERATION_NAME,
  validate: noBody(GET_BUNNY_VIEW_STATE_OPERATION_NAME),
};

export const reportBunnyViewStateOperation: WebuiOperation<
  { readonly panelOpen: boolean; readonly spaceId?: string },
  { readonly success: true }
> = {
  name: REPORT_BUNNY_VIEW_STATE_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(REPORT_BUNNY_VIEW_STATE_OPERATION_NAME, body);
    if (!record.ok) return record;
    if (typeof record.body.panelOpen !== "boolean")
      return invalidBody(`${REPORT_BUNNY_VIEW_STATE_OPERATION_NAME} panelOpen must be a boolean`);
    const spaceId = optionalString(REPORT_BUNNY_VIEW_STATE_OPERATION_NAME, record.body, "spaceId");
    if (spaceId !== undefined && typeof spaceId !== "string") return spaceId;
    return {
      ok: true,
      body: { panelOpen: record.body.panelOpen, ...(spaceId !== undefined ? { spaceId } : {}) },
    };
  },
};

export const getBunnyPinnedSpacesOperation: WebuiOperation<undefined, readonly string[]> = {
  name: GET_BUNNY_PINNED_SPACES_OPERATION_NAME,
  validate: noBody(GET_BUNNY_PINNED_SPACES_OPERATION_NAME),
};

export const setBunnyPinnedSpacesOperation: WebuiOperation<
  { readonly spaceIds: readonly string[] },
  readonly string[]
> = {
  name: SET_BUNNY_PINNED_SPACES_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(SET_BUNNY_PINNED_SPACES_OPERATION_NAME, body);
    if (!record.ok) return record;
    const raw = record.body.spaceIds;
    if (
      !Array.isArray(raw) ||
      raw.some((id) => typeof id !== "string" || id.trim().length === 0)
    ) {
      return invalidBody(
        `${SET_BUNNY_PINNED_SPACES_OPERATION_NAME} spaceIds must be an array of non-empty strings`,
      );
    }
    const seen = new Set<string>();
    const spaceIds: string[] = [];
    for (const id of raw) {
      const trimmed = id.trim();
      if (seen.has(trimmed)) continue;
      seen.add(trimmed);
      spaceIds.push(trimmed);
    }
    return { ok: true, body: { spaceIds } };
  },
};

export const getBunnyModelPlansOperation: WebuiOperation<
  { readonly sessionId: string },
  WebuiBunnyModelPlans
> = {
  name: GET_BUNNY_MODEL_PLANS_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(GET_BUNNY_MODEL_PLANS_OPERATION_NAME, body);
    if (!record.ok) return record;
    const sessionId = requireNonEmptyString(
      GET_BUNNY_MODEL_PLANS_OPERATION_NAME,
      record.body,
      "sessionId",
    );
    if (typeof sessionId !== "string") return sessionId;
    return { ok: true, body: { sessionId } };
  },
};

export const applyBunnyModelPresetOperation: WebuiOperation<
  { readonly sessionId: string; readonly presetId: string },
  { readonly success: true }
> = {
  name: APPLY_BUNNY_MODEL_PRESET_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(APPLY_BUNNY_MODEL_PRESET_OPERATION_NAME, body);
    if (!record.ok) return record;
    const sessionId = requireNonEmptyString(
      APPLY_BUNNY_MODEL_PRESET_OPERATION_NAME,
      record.body,
      "sessionId",
    );
    if (typeof sessionId !== "string") return sessionId;
    // An empty id is the runtime's "clear the preset" answer, so it is a string
    // here rather than a non-empty one.
    if (typeof record.body.presetId !== "string")
      return invalidBody(
        `${APPLY_BUNNY_MODEL_PRESET_OPERATION_NAME} presetId must be a string`,
      );
    return { ok: true, body: { sessionId, presetId: record.body.presetId } };
  },
};

export const changeBunnyTaskModelOperation: WebuiOperation<
  { readonly model?: WebuiBunnyModelRef | null },
  { readonly success: boolean }
> = {
  name: CHANGE_BUNNY_TASK_MODEL_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(CHANGE_BUNNY_TASK_MODEL_OPERATION_NAME, body);
    if (!record.ok) return record;
    const raw = record.body.model;
    if (raw === undefined || raw === null) return { ok: true, body: { model: raw ?? null } };
    const model = readModelRef(CHANGE_BUNNY_TASK_MODEL_OPERATION_NAME, raw);
    if ("ok" in model) return model;
    return { ok: true, body: { model } };
  },
};

export const createBunnySpaceOperation: WebuiOperation<
  { readonly name: string; readonly goal?: string },
  WebuiBunnySpace
> = {
  name: CREATE_BUNNY_SPACE_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(CREATE_BUNNY_SPACE_OPERATION_NAME, body);
    if (!record.ok) return record;
    const name = requireNonEmptyString(CREATE_BUNNY_SPACE_OPERATION_NAME, record.body, "name");
    if (typeof name !== "string") return name;
    const goal = optionalString(CREATE_BUNNY_SPACE_OPERATION_NAME, record.body, "goal");
    if (goal !== undefined && typeof goal !== "string") return goal;
    return { ok: true, body: { name, ...(goal !== undefined ? { goal } : {}) } };
  },
};

export const updateBunnySpaceOperation: WebuiOperation<
  WebuiBunnySpaceInput & { readonly spaceId: string },
  WebuiBunnySpace
> = {
  name: UPDATE_BUNNY_SPACE_OPERATION_NAME,
  validate: (body) => {
    const record = requireRecord(UPDATE_BUNNY_SPACE_OPERATION_NAME, body);
    if (!record.ok) return record;
    const spaceId = requireNonEmptyString(
      UPDATE_BUNNY_SPACE_OPERATION_NAME,
      record.body,
      "spaceId",
    );
    if (typeof spaceId !== "string") return spaceId;
    const name = optionalString(UPDATE_BUNNY_SPACE_OPERATION_NAME, record.body, "name");
    if (name !== undefined && typeof name !== "string") return name;
    const goal = optionalString(UPDATE_BUNNY_SPACE_OPERATION_NAME, record.body, "goal");
    if (goal !== undefined && typeof goal !== "string") return goal;
    return {
      ok: true,
      body: {
        spaceId,
        ...(name !== undefined ? { name } : {}),
        ...(goal !== undefined ? { goal } : {}),
      },
    };
  },
};
