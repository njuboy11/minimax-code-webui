// Bunny's mark: the rabbit head, drawn here rather than shipped as an asset.
//
// The icon set has no rabbit, and a new binary asset is not something this
// change should add. The head is one path with two eye holes (`evenodd`), so it
// reads the same on any surface and takes the surrounding text colour — which is
// what lets the rail row and the workbench header share one glyph.
import type { ReactElement } from "react";

/** The head outline with both eyes cut out of it. */
const HEAD_WITH_EYES =
  "M4.8 15.6a7.2 6 0 1 0 14.4 0a7.2 6 0 1 0-14.4 0Z" +
  "M8.4 14.9a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z" +
  "M13.6 14.9a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z";

export function BunnyGlyph({ className }: { readonly className?: string }): ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      focusable="false"
      aria-hidden="true"
      fill="currentColor"
      className={className}
    >
      <rect x="6.4" y="2.2" width="3.6" height="9.8" rx="1.8" />
      <rect x="14" y="2.2" width="3.6" height="9.8" rx="1.8" />
      <path fillRule="evenodd" d={HEAD_WITH_EYES} />
    </svg>
  );
}

/** The avatar tile: the glyph on the soft accent surface the panel header carries. */
export function BunnyAvatar({
  size = "regular",
}: {
  readonly size?: "compact" | "regular";
}): ReactElement {
  // The modifier class is written out rather than interpolated. The build keeps
  // a rule only when the scanned sources contain its selector, and a
  // `webui-bunny-avatar--${size}` template is not a selector it can see: both
  // size rules were dropped, the tile took its content's size and pushed the
  // panel's title and settings button out of the header.
  const className =
    size === "compact"
      ? "webui-bunny-avatar webui-bunny-avatar--compact"
      : "webui-bunny-avatar webui-bunny-avatar--regular";
  return (
    <span className={className} aria-hidden="true">
      <BunnyGlyph className="webui-bunny-glyph" />
    </span>
  );
}
