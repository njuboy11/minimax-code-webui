// The rail's Agent Team section: the agents a person can start a task with,
// and the way into custom agent management.
//
// The shell builds this node and hands it to `SessionRailRegion`, the same
// shape as `bunnyEntry`: the rail module stays free of another business's rows.

import { useEffect, useState, type ReactElement } from "react";
import { IconPlus } from "@tabler/icons-react";
import {
  useWebuiPluginWorkflows,
  useWebuiPluginWorkflowsState,
} from "../bindings/use-query-state.js";
import type { WebuiAgentOption } from "../features/plugins/contracts/plugin-rows.js";
import { RailRow } from "../features/sessions/ui/RailRow.js";
import { WebuiAgentAvatar } from "../ui/agent-avatar.js";
import { useWebuiToastError } from "../ui/toast.js";

export function AgentTeamRailSection({
  onChatWithAgent,
  onOpenCustomAgents,
}: {
  readonly onChatWithAgent: (name: string) => Promise<void>;
  readonly onOpenCustomAgents: () => void;
}): ReactElement {
  const workflows = useWebuiPluginWorkflows();
  const revision = useWebuiPluginWorkflowsState().revision;
  const [agents, setAgents] = useState<readonly WebuiAgentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useWebuiToastError(error || undefined, { testId: "rail-agent-team-error" });
  useEffect(() => {
    if (!workflows) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    void workflows.listAgentOptions()
      .then((list) => {
        if (cancelled) return;
        setAgents(list);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        // The section still offers the custom-agent entry when the listing
        // cannot be read; a failed read is not a reason to hide the way in.
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [workflows, revision]);
  const startChat = async (name: string) => {
    setError("");
    try {
      await onChatWithAgent(name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <section className="webui-rail-agent-team" data-testid="rail-agent-team" aria-label="Agent 团队">
      <div className="webui-rail-agent-team-label">Agent 团队</div>
      {loading && agents.length === 0 ? <div className="webui-rail-agent-team-hint">正在加载 Agent…</div> : null}
      {agents.map((agent) => (
        <RailRow
          key={agent.name}
          label={agent.displayName || agent.name}
          icon={<WebuiAgentAvatar agentName={agent.name} size="tiny" />}
          onSelect={() => { void startChat(agent.name); }}
        />
      ))}
      <RailRow
        label="自定义 Agent"
        icon={<IconPlus aria-hidden="true" size={16} stroke={1.7} />}
        onSelect={onOpenCustomAgents}
      />
    </section>
  );
}
