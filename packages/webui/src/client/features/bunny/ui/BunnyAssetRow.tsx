// One delivered file or link, as a row: its mark, its name and when it landed.
//
// A link is opened in a new tab, because that is what the address is for; a
// file is handed to whoever can open it (`onOpen`), and a row with nobody to
// hand it to stays a plain label rather than a control that does nothing.
import type { ReactElement } from "react";
import { IconFile, IconFileText, IconLink, IconPhoto } from "@tabler/icons-react";

import { WebuiButton, WebuiButtonLink } from "../../../ui/button.js";
import type { WebuiArtifact } from "../../../../shared/contracts/artifacts.js";
import { webuiBunnyTimeLabel } from "../projection/bunny-view.js";

function BunnyAssetIcon({ category }: { readonly category: string }): ReactElement {
  // Written out rather than interpolated: the build keeps a rule only when the
  // scanned sources contain its selector.
  const className =
    category === "document"
      ? "webui-bunny-asset-icon webui-bunny-asset-icon--document"
      : category === "image"
        ? "webui-bunny-asset-icon webui-bunny-asset-icon--image"
        : category === "link"
          ? "webui-bunny-asset-icon webui-bunny-asset-icon--link"
          : "webui-bunny-asset-icon";
  return (
    <span className={className} aria-hidden="true">
      {category === "document" ? (
        <IconFileText size={16} stroke={1.7} />
      ) : category === "image" ? (
        <IconPhoto size={16} stroke={1.7} />
      ) : category === "link" ? (
        <IconLink size={16} stroke={1.7} />
      ) : (
        <IconFile size={16} stroke={1.7} />
      )}
    </span>
  );
}

export interface BunnyAssetRowProps {
  readonly artifact: WebuiArtifact;
  readonly now: number;
  readonly onOpen?: (artifact: WebuiArtifact) => void;
}

/** One 资料 row. */
export function BunnyAssetRow({ artifact, now, onOpen }: BunnyAssetRowProps): ReactElement {
  const time = webuiBunnyTimeLabel(artifact.deliveredAtMs, now);
  const name = artifact.name || artifact.path;
  const isLink = artifact.category === "link" && /^https?:/i.test(artifact.path);
  const body = (
    <>
      <BunnyAssetIcon category={artifact.category} />
      <span className="webui-bunny-asset-name">{name}</span>
    </>
  );
  return (
    <div className="webui-bunny-asset-row" data-testid="bunny-asset-row">
      {isLink ? (
        <WebuiButtonLink
          variant="plain"
          size="compact"
          className="webui-bunny-asset-open"
          href={artifact.path}
          target="_blank"
          rel="noreferrer noopener"
        >
          {body}
        </WebuiButtonLink>
      ) : onOpen ? (
        <WebuiButton
          variant="plain"
          size="compact"
          className="webui-bunny-asset-open"
          data-testid="bunny-asset-open"
          onClick={() => onOpen(artifact)}
        >
          {body}
        </WebuiButton>
      ) : (
        <span className="webui-bunny-asset-open">{body}</span>
      )}
      {time ? <span className="webui-bunny-asset-time">{time}</span> : null}
    </div>
  );
}
