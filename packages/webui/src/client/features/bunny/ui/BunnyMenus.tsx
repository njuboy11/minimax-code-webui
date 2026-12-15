// The three menus the workbench opens: a Space row's, a task row's and the
// detail page's status filter.
//
// Each is the shared dropdown with the shared menu rows; what lives here is
// which choices a row offers and what each one says. The open state is the
// menu's own — a row does not have to be told whether it is open to be drawn,
// so a closed menu renders through `renderToStaticMarkup` like any other row.
import { useState, type ReactElement } from "react";
import {
  IconChevronDown,
  IconCopy,
  IconDots,
  IconInfoCircle,
  IconMessageCirclePlus,
  IconPin,
  IconPinFilled,
} from "@tabler/icons-react";

import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiDropdown } from "../../../ui/Dropdown.js";
import { WebuiMenuItem, WebuiMenuSeparator } from "../../../ui/menu-item.js";
import { BunnyTaskStatusIcon } from "./BunnyTaskRow.js";

/**
 * Which tasks the detail page shows. A Space has no status of its own in the
 * kernel, so the filter is the tasks' own group.
 */
export type WebuiBunnyStatusFilter = "all" | "todo" | "running" | "finished";

/** What the task-status filter says, in the control's own words. */
export const WEBUI_BUNNY_STATUS_FILTER_LABEL: Readonly<Record<WebuiBunnyStatusFilter, string>> = {
  all: "全部",
  todo: "待办",
  running: "进行中",
  finished: "已结束",
};

/** The caption that keeps the filter's scope unambiguous: it filters tasks, not the Space. */
export const WEBUI_BUNNY_STATUS_FILTER_CAPTION = "任务状态";

export interface BunnySpaceRowMenuProps {
  readonly name: string;
  readonly pinned: boolean;
  readonly onTogglePin: () => void;
  readonly onOpenDetail: () => void;
}

/** A Space row's 「…」: 置顶 and 详情. */
export function BunnySpaceRowMenu({
  name,
  pinned,
  onTogglePin,
  onOpenDetail,
}: BunnySpaceRowMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <WebuiDropdown
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      managed
      role="menu"
      ariaLabel={`${name} 的操作`}
      align="end"
      className="webui-bunny-menu"
      testId="bunny-space-menu-panel"
      trigger={(triggerProps) => {
        const { ref, ...rest } = triggerProps;
        return (
          <WebuiIconButton
            {...rest}
            ref={ref}
            tone="bare"
            size="compact"
            className="webui-bunny-row-menu"
            label={`${name} 的更多操作`}
            data-testid="bunny-space-menu"
          >
            <IconDots aria-hidden="true" size={16} stroke={1.7} />
          </WebuiIconButton>
        );
      }}
    >
      <WebuiMenuItem
        className="webui-bunny-menu-item"
        icon={
          pinned ? (
            <IconPinFilled aria-hidden="true" size={16} stroke={1.7} />
          ) : (
            <IconPin aria-hidden="true" size={16} stroke={1.7} />
          )
        }
        data-testid="bunny-space-menu-pin"
        onClick={() => {
          setOpen(false);
          onTogglePin();
        }}
      >
        {pinned ? "取消置顶" : "置顶"}
      </WebuiMenuItem>
      <WebuiMenuItem
        className="webui-bunny-menu-item"
        icon={<IconInfoCircle aria-hidden="true" size={16} stroke={1.7} />}
        data-testid="bunny-space-menu-detail"
        onClick={() => {
          setOpen(false);
          onOpenDetail();
        }}
      >
        详情
      </WebuiMenuItem>
    </WebuiDropdown>
  );
}

export interface BunnyTaskRowMenuProps {
  readonly title: string;
  readonly onQuote?: () => void;
  readonly onCopySessionId?: () => void;
}

/** A task row's 「…」: 引用到对话框 and 复制会话 ID. */
export function BunnyTaskRowMenu({
  title,
  onQuote,
  onCopySessionId,
}: BunnyTaskRowMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <WebuiDropdown
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      managed
      role="menu"
      ariaLabel={`${title} 的操作`}
      align="end"
      className="webui-bunny-menu"
      testId="bunny-task-menu-panel"
      trigger={(triggerProps) => {
        const { ref, ...rest } = triggerProps;
        return (
          <WebuiIconButton
            {...rest}
            ref={ref}
            tone="bare"
            size="compact"
            className="webui-bunny-row-menu"
            label={`${title} 的更多操作`}
            data-testid="bunny-task-menu"
          >
            <IconDots aria-hidden="true" size={16} stroke={1.7} />
          </WebuiIconButton>
        );
      }}
    >
      {onQuote ? (
        <WebuiMenuItem
          className="webui-bunny-menu-item"
          icon={<IconMessageCirclePlus aria-hidden="true" size={16} stroke={1.7} />}
          data-testid="bunny-task-quote"
          onClick={() => {
            setOpen(false);
            onQuote();
          }}
        >
          引用到对话框
        </WebuiMenuItem>
      ) : null}
      {onCopySessionId ? (
        <WebuiMenuItem
          className="webui-bunny-menu-item"
          icon={<IconCopy aria-hidden="true" size={16} stroke={1.7} />}
          data-testid="bunny-task-copy-id"
          onClick={() => {
            setOpen(false);
            onCopySessionId();
          }}
        >
          复制会话 ID
        </WebuiMenuItem>
      ) : null}
    </WebuiDropdown>
  );
}

export interface BunnyStatusFilterMenuProps {
  readonly value: WebuiBunnyStatusFilter;
  readonly onChange: (value: WebuiBunnyStatusFilter) => void;
}

const STATUS_FILTERS: readonly Exclude<WebuiBunnyStatusFilter, "all">[] = [
  "todo",
  "running",
  "finished",
];

/**
 * The detail page's task-status filter.
 *
 * A Space has no status of its own in the kernel, so this filters the tasks
 * the 任务 tab shows and is labelled as a task filter. 全部 is every task, and
 * the three states are the groups a task can be in.
 */
export function BunnyStatusFilterMenu({
  value,
  onChange,
}: BunnyStatusFilterMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const choose = (next: WebuiBunnyStatusFilter): void => {
    setOpen(false);
    onChange(next);
  };
  return (
    <WebuiDropdown
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      managed
      role="menu"
      ariaLabel="按任务状态筛选任务"
      align="end"
      className="webui-bunny-menu"
      testId="bunny-status-filter-panel"
      trigger={(triggerProps) => {
        const { ref, ...rest } = triggerProps;
        return (
          <WebuiButton
            {...rest}
            ref={ref}
            variant="quiet-secondary"
            size="compact"
            className="webui-bunny-status-trigger"
            data-testid="bunny-status-filter"
          >
            <span>{WEBUI_BUNNY_STATUS_FILTER_LABEL[value]}</span>
            <IconChevronDown aria-hidden="true" size={14} stroke={1.7} />
          </WebuiButton>
        );
      }}
    >
      {STATUS_FILTERS.map((filter) => (
        <WebuiMenuItem
          key={filter}
          className="webui-bunny-menu-item"
          icon={<BunnyTaskStatusIcon group={filter} />}
          data-testid={`bunny-status-filter-${filter}`}
          onClick={() => choose(filter)}
        >
          {WEBUI_BUNNY_STATUS_FILTER_LABEL[filter]}
        </WebuiMenuItem>
      ))}
      <WebuiMenuSeparator />
      <WebuiMenuItem
        className="webui-bunny-menu-item"
        data-testid="bunny-status-filter-all"
        onClick={() => choose("all")}
      >
        全部任务
      </WebuiMenuItem>
    </WebuiDropdown>
  );
}
