// Owns the workspace file-tree feature: the recursive tree component and the
// file lookup/filter helpers. A different implementer works in this file; the
// container in `WorkspacePanels.tsx` only imports from it.

import { memo, type DragEvent, type ReactElement, type ReactNode } from "react";
import { IconStar, IconStarFilled } from "@tabler/icons-react";
import type { WebuiWorkspaceFile } from "../../../../shared/contracts/workspace.js";
import { WebuiIconChevronRight, WebuiIconFileForName } from "../../../shell/icons.js";
import { WebuiButton, WebuiIconButton } from "../../../ui/button.js";
import { WebuiDisclosure, WebuiMotionSlot } from "../../../ui/page.js";
import { FeedbackLiveRegion } from "../../../ui/feedback.js";
import { useWebuiToastError } from "../../../ui/toast.js";

// The pure tree helpers moved to `features/workspace/projection/workspace-file-tree.ts`
// so the tree query owner merges with the same function the component walks with.
// Re-exported here so this module's public surface is unchanged.
export {
  filterWorkspaceFiles,
  mergeWorkspaceFileChildren,
  findWorkspaceFile,
  getWorkspaceFileParentPaths,
  flattenWebuiWorkspaceFiles,
  selectWebuiWorkspaceFiles,
} from "../projection/workspace-file-tree.js";

/**
 * A directory whose read failed.
 *
 * The failure is said once, as a toast, and the directory keeps the tree's own
 * empty state: the read that would have filled it did not answer, and the
 * notice says why.
 */
function FileTreeDirectoryFailure({
  message,
  children,
}: {
  readonly message: string;
  readonly children: ReactNode;
}): ReactElement {
  useWebuiToastError(message);
  return <>{children}</>;
}

export interface FileTreeOrganizeProps {
  /** 整理 mode: rows show checkboxes and clicks select instead of opening. */
  readonly organizeMode?: boolean;
  readonly selectedFilePaths?: ReadonlySet<string>;
  readonly onToggleFileSelection?: (file: WebuiWorkspaceFile) => void;
  readonly favoritePaths?: ReadonlySet<string>;
  readonly onToggleFavorite?: (file: WebuiWorkspaceFile) => void;
  /** Drag payload for the 常用 drop group and reordering. */
  readonly onFileDragStart?: (file: WebuiWorkspaceFile, event: DragEvent<HTMLElement>) => void;
}

function FileTreeView({ files, onOpen, expandedPaths, loadingPaths, directoryErrors, onToggle, selectedPath, organizeMode = false, selectedFilePaths, onToggleFileSelection, favoritePaths, onToggleFavorite, onFileDragStart }: { readonly files: readonly WebuiWorkspaceFile[]; readonly onOpen: (file: WebuiWorkspaceFile) => void; readonly expandedPaths: ReadonlySet<string>; readonly loadingPaths: ReadonlySet<string>; readonly directoryErrors: Readonly<Record<string, string>>; readonly onToggle: (file: WebuiWorkspaceFile) => void; readonly selectedPath?: string } & FileTreeOrganizeProps): ReactElement {
  return <div className="webui-file-tree">{files.map((file) => {
    const expanded = expandedPaths.has(file.path);
    const isFile = file.type !== "directory";
    const isSelected = isFile && (selectedFilePaths?.has(file.path) ?? false);
    const isFavorite = isFile && (favoritePaths?.has(file.path) ?? false);
    // The directory's own content, drawn the same way whether or not the read
    // that would have filled it answered.
    const children = file.children?.length
      ? <FileTree files={file.children} onOpen={onOpen} expandedPaths={expandedPaths} loadingPaths={loadingPaths} directoryErrors={directoryErrors} onToggle={onToggle} selectedPath={selectedPath} organizeMode={organizeMode} selectedFilePaths={selectedFilePaths} onToggleFileSelection={onToggleFileSelection} favoritePaths={favoritePaths} onToggleFavorite={onToggleFavorite} onFileDragStart={onFileDragStart} />
      : <p>此文件夹为空。</p>;
    return <div key={file.path} className="webui-file-tree-item-group">
      <div
        className="webui-file-tree-item"
        data-webui-file-drop-path={organizeMode && isFile ? file.path : undefined}
        draggable={organizeMode && isFile ? true : undefined}
        onDragStart={organizeMode && isFile && onFileDragStart ? (event) => onFileDragStart(file, event) : undefined}
      >
        {organizeMode && isFile ? (
          <input
            type="checkbox"
            className="webui-file-tree-checkbox"
            aria-label={`选择 ${file.name}`}
            data-webui-file-select={file.path}
            checked={isSelected}
            onChange={() => onToggleFileSelection?.(file)}
            onClick={(event) => event.stopPropagation()}
          />
        ) : null}
        <WebuiButton variant="selectable-row" size="regular" className="webui-file-tree-row" aria-current={file.path === selectedPath ? "true" : undefined} aria-expanded={file.type === "directory" ? expanded : undefined} aria-busy={file.type === "directory" && loadingPaths.has(file.path) ? "true" : undefined} aria-pressed={organizeMode && isFile ? isSelected : undefined} onClick={() => file.type === "directory" ? onToggle(file) : organizeMode ? onToggleFileSelection?.(file) : onOpen(file)}>
          {file.type === "directory" ? (
            <WebuiMotionSlot kind="disclosure-transform" rotation={expanded ? 90 : 0}>
              <WebuiIconChevronRight className="inline size-3" />
            </WebuiMotionSlot>
          ) : <WebuiIconFileForName fileName={file.name} className="inline size-3" />} <span className="min-w-0 flex-1 truncate">{file.name}</span>
        </WebuiButton>
        {isFile && onToggleFavorite ? (
          <WebuiIconButton
            tone="bare"
            size="micro"
            className={`webui-file-tree-pin${isFavorite ? " is-favorite" : ""}`}
            label={isFavorite ? `取消常用：${file.name}` : `设为常用：${file.name}`}
            title={isFavorite ? "取消常用" : "设为常用"}
            aria-pressed={isFavorite}
            data-webui-file-pin={file.path}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onToggleFavorite(file);
            }}
          >
            {isFavorite
              ? <IconStarFilled aria-hidden="true" size={14} stroke={1.5} />
              : <IconStar aria-hidden="true" size={14} stroke={1.5} />}
          </WebuiIconButton>
        ) : null}
      </div>
      {file.type === "directory" ? <WebuiDisclosure as="div" open={expanded} mountOnOpen className="webui-file-tree-disclosure">
        <div className="webui-file-tree-children">
          {/* 目录在读取中是一条播报；契约的 div 仍带 role="status"，
              `.webui-file-tree-children > [role="status"]` 继续命中。 */}
          {loadingPaths.has(file.path) ? <FeedbackLiveRegion>正在加载目录…</FeedbackLiveRegion>
            : directoryErrors[file.path] ? <FileTreeDirectoryFailure message={directoryErrors[file.path]}>{children}</FileTreeDirectoryFailure>
              : children}
        </div>
      </WebuiDisclosure> : null}
    </div>;
  })}</div>;
}

export const FileTree = memo(FileTreeView);
