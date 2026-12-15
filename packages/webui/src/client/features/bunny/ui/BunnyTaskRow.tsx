// One task, as the workbench draws it — in a Space's group and on the detail
// page's 任务 tab.
//
// Pure: everything it shows is in the row the projection built and the `now` it
// is handed, so both placements are assertable through `renderToStaticMarkup`
// (this package has no jsdom). The two placements differ only in where the
// status mark sits: a group row carries it at the left of the title, the detail
// row carries it in the line under the title, with what the task ended as.
import type { KeyboardEvent, MouseEvent, ReactElement, ReactNode } from "react";
import { IconCheck, IconChevronRight, IconCircle, IconCircleHalf2, IconLink } from "@tabler/icons-react";

import {
  webuiBunnyTimeLabel,
  type WebuiBunnyTaskGroup,
  type WebuiBunnyTaskRow,
} from "../projection/bunny-view.js";

/**
 * What a row's time reads as.
 *
 * A closed task says what it ended as next to when it ended ("已完成 · 昨天
 * 21:07"), because a bare time on a finished row leaves the reader to guess
 * whether it is still moving. An open one is only timed.
 */
export function webuiBunnyTaskMetaLabel(row: WebuiBunnyTaskRow, now: number): string {
  const time = webuiBunnyTimeLabel(row.at, now);
  if (row.group !== "finished") return time;
  return time ? `${row.statusLabel} · ${time}` : row.statusLabel;
}

/** The text 引用到对话框 hands the composer: the task, named. */
export function webuiBunnyTaskQuote(row: WebuiBunnyTaskRow): string {
  const title = row.title || row.sessionId;
  return row.statusLabel ? `任务「${title}」（${row.statusLabel}）` : `任务「${title}」`;
}

/** The mark a task's group reads with: a hollow ring, a half ring, a check. */
export function BunnyTaskStatusIcon({
  group,
}: {
  readonly group: WebuiBunnyTaskGroup;
}): ReactElement {
  // The three classes are written out rather than interpolated: the build keeps
  // a rule only when the scanned sources contain its selector, and a
  // `webui-bunny-task-status--${group}` template is not a selector it can see.
  const className =
    group === "todo"
      ? "webui-bunny-task-status webui-bunny-task-status--todo"
      : group === "running"
        ? "webui-bunny-task-status webui-bunny-task-status--running"
        : "webui-bunny-task-status webui-bunny-task-status--finished";
  return (
    <span className={className} aria-hidden="true">
      {group === "todo" ? (
        <IconCircle size={16} stroke={1.7} />
      ) : group === "running" ? (
        <IconCircleHalf2 size={16} stroke={1.7} />
      ) : (
        <IconCheck size={16} stroke={2} />
      )}
    </span>
  );
}

export interface BunnyTaskRowViewProps {
  readonly row: WebuiBunnyTaskRow;
  readonly now: number;
  /** `list` is a row in a Space's group; `detail` is the 任务 tab's row. */
  readonly variant: "list" | "detail";
  /** The row's own 「…」 menu, when the surface has one. */
  readonly menu?: ReactNode;
  /** Primary action: open the task's conversation in a tab. */
  readonly onOpenTask?: () => void;
}

/** One task row, in either placement. */
export function BunnyTaskRowView({
  row,
  now,
  variant,
  menu,
  onOpenTask,
}: BunnyTaskRowViewProps): ReactElement {
  const meta = webuiBunnyTaskMetaLabel(row, now);
  const title = row.title || row.sessionId;
  const openable = onOpenTask !== undefined;
  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (!onOpenTask) return;
    const target = event.target as Element | null;
    if (target?.closest("a,button,input,textarea,select,[role='menu']")) return;
    onOpenTask();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!onOpenTask || event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpenTask();
  };
  const className =
    variant === "detail"
      ? "webui-bunny-task-row webui-bunny-task-row--detail"
      : "webui-bunny-task-row";
  return (
    <div
      className={openable ? `${className} webui-bunny-task-row--openable` : className}
      data-testid="bunny-task-row"
      data-webui-bunny-task-group={row.group}
      {...(openable
        ? {
            role: "link",
            tabIndex: 0,
            "aria-label": `打开任务对话：${title}`,
            "data-webui-bunny-task-openable": "true",
            onClick: handleClick,
            onKeyDown: handleKeyDown,
          }
        : {})}
    >
      {variant === "list" ? <BunnyTaskStatusIcon group={row.group} /> : null}
      <div className="webui-bunny-task-body">
        <div className="webui-bunny-task-head">
          <span className="webui-bunny-task-title">{title}</span>
          {variant === "list" && meta ? (
            <span className="webui-bunny-task-time">{meta}</span>
          ) : null}
        </div>
        {variant === "detail" ? (
          <div className="webui-bunny-task-meta">
            <BunnyTaskStatusIcon group={row.group} />
            <span className="webui-bunny-task-meta-label">{meta}</span>
          </div>
        ) : null}
        {row.waitingDetail ? <p className="webui-bunny-task-note">{row.waitingDetail}</p> : null}
        {row.errorMessage ? <p className="webui-bunny-task-error">{row.errorMessage}</p> : null}
        {row.links.length > 0 ? (
          <ul className="webui-bunny-task-links">
            {row.links.map((link) => (
              <li key={link.id} className="webui-bunny-task-link">
                {link.href ? (
                  <a
                    className="webui-bunny-task-link-anchor"
                    href={link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <IconLink aria-hidden="true" size={14} stroke={1.7} />
                    <span>{link.label}</span>
                  </a>
                ) : (
                  <span className="webui-bunny-task-link-label">
                    <IconLink aria-hidden="true" size={14} stroke={1.7} />
                    <span>{link.label}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {openable ? (
        <IconChevronRight
          aria-hidden="true"
          size={14}
          stroke={1.7}
          className="webui-bunny-task-open-chevron"
        />
      ) : null}
      {menu}
    </div>
  );
}
