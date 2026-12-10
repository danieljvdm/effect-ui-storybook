import type * as Ui from "effect/ui";
import type * as UiHtml from "effect/ui/html";

type Tags<M> = Ui.View.Tags<UiHtml.Html.Elements, M>;

type IconSize = 12 | 14;

/*
 * Geometric 1.5px-stroke icons. Strokes are centred on quarter-pixel
 * coordinates (n.25 / n.75) so both edges land on whole device pixels at 2x
 * and the 1x rendering stays balanced.
 */
const frame = <M>(h: Tags<M>, size: IconSize, className: string | undefined) =>
  h.svg.class(className === undefined ? "sb-icon" : `sb-icon ${className}`).attrs({
    width: String(size),
    height: String(size),
    viewBox: `0 0 ${size} ${size}`,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "square",
    "stroke-linejoin": "miter",
    "aria-hidden": "true",
  });

export const sidebar = <M>(h: Tags<M>, className?: string) =>
  frame(h, 14, className).children(
    h.rect.attrs({ x: "1.75", y: "2.75", width: "10.5", height: "8.5" }),
    h.line.attrs({ x1: "5.25", y1: "2.75", x2: "5.25", y2: "11.25" }),
  );

export const search = <M>(h: Tags<M>, className?: string) =>
  frame(h, 14, className).children(
    h.circle.attrs({ cx: "6.25", cy: "6.25", r: "3.75" }),
    h.line.attrs({ x1: "9.25", y1: "9.25", x2: "11.75", y2: "11.75" }),
  );

export const close = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(
    h.line.attrs({ x1: "3.25", y1: "3.25", x2: "8.75", y2: "8.75" }),
    h.line.attrs({ x1: "8.75", y1: "3.25", x2: "3.25", y2: "8.75" }),
  );

export const chevronRight = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(h.polyline.attr("points", "4.75,2.75 8,6 4.75,9.25"));

export const chevronDown = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(h.polyline.attr("points", "2.75,4.75 6,8 9.25,4.75"));

export const remount = <M>(h: Tags<M>, className?: string) =>
  frame(h, 14, className).children(
    h.path.attr("d", "M11.25 7.25A4.25 4.25 0 1 1 9.75 4"),
    h.polyline.attr("points", "10.25,1.25 10.25,4.25 7.25,4.25"),
  );

export const reset = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(
    h.path.attr("d", "M2.25 6.25A3.75 3.75 0 1 0 3.5 3.5"),
    h.polyline.attr("points", "2.75,1.25 2.75,3.75 5.25,3.75"),
  );

export const clear = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(
    h.circle.attrs({ cx: "6", cy: "6", r: "4.25" }),
    h.line.attrs({ x1: "3.25", y1: "8.75", x2: "8.75", y2: "3.25" }),
  );

export const alert = <M>(h: Tags<M>, className?: string) =>
  frame(h, 12, className).children(
    h.circle.attrs({ cx: "6", cy: "6", r: "4.75" }),
    h.line.attrs({ x1: "6", y1: "3.75", x2: "6", y2: "6.25" }),
    h.line.attrs({ x1: "6", y1: "8.25", x2: "6", y2: "8.25" }),
  );

export const expand = <M>(h: Tags<M>, className?: string) =>
  frame(h, 14, className).children(
    h.polyline.attr("points", "1.75,5.25 1.75,1.75 5.25,1.75"),
    h.polyline.attr("points", "8.75,1.75 12.25,1.75 12.25,5.25"),
    h.polyline.attr("points", "12.25,8.75 12.25,12.25 8.75,12.25"),
    h.polyline.attr("points", "5.25,12.25 1.75,12.25 1.75,8.75"),
  );

export const collapse = <M>(h: Tags<M>, className?: string) =>
  frame(h, 14, className).children(
    h.polyline.attr("points", "5.25,1.75 5.25,5.25 1.75,5.25"),
    h.polyline.attr("points", "8.75,1.75 8.75,5.25 12.25,5.25"),
    h.polyline.attr("points", "12.25,8.75 8.75,8.75 8.75,12.25"),
    h.polyline.attr("points", "1.75,8.75 5.25,8.75 5.25,12.25"),
  );

export type ViewportIcon = "responsive" | "375" | "768" | "1280";

export const viewport = <M>(h: Tags<M>, value: ViewportIcon, className?: string) => {
  switch (value) {
    case "responsive":
      return frame(h, 14, className).children(
        h.line.attrs({ x1: "1.75", y1: "3.75", x2: "1.75", y2: "10.25" }),
        h.line.attrs({ x1: "12.25", y1: "3.75", x2: "12.25", y2: "10.25" }),
        h.line.attrs({ x1: "4.25", y1: "7", x2: "9.75", y2: "7" }),
        h.polyline.attr("points", "5.75,5.25 4,7 5.75,8.75"),
        h.polyline.attr("points", "8.25,5.25 10,7 8.25,8.75"),
      );

    case "375":
      return frame(h, 14, className).children(
        h.rect.attrs({ x: "3.75", y: "1.75", width: "6.5", height: "10.5" }),
        h.line.attrs({ x1: "6.25", y1: "9.75", x2: "7.75", y2: "9.75" }),
      );

    case "768":
      return frame(h, 14, className).children(
        h.rect.attrs({ x: "2.25", y: "1.75", width: "9.5", height: "10.5" }),
        h.line.attrs({ x1: "6.25", y1: "9.75", x2: "7.75", y2: "9.75" }),
      );

    case "1280":
      return frame(h, 14, className).children(
        h.rect.attrs({ x: "1.75", y: "2.25", width: "10.5", height: "7.5" }),
        h.line.attrs({ x1: "4.75", y1: "12.25", x2: "9.25", y2: "12.25" }),
      );
  }
};

export type ThemeIcon = "system" | "light" | "dark" | "grid";

export const theme = <M>(h: Tags<M>, value: ThemeIcon, className?: string) => {
  switch (value) {
    case "system":
      return frame(h, 14, className).children(
        h.circle.attrs({ cx: "7", cy: "7", r: "5.25" }),
        h.path.attrs({ d: "M7 1.75A5.25 5.25 0 0 1 7 12.25Z", fill: "currentColor" }),
      );

    case "light":
      return frame(h, 14, className).children(
        h.circle.attrs({ cx: "7", cy: "7", r: "2.25" }),
        h.path.attr(
          "d",
          "M7 1.25V2.25M7 11.75V12.75M1.25 7H2.25M11.75 7H12.75M2.95 2.95L3.65 3.65M10.35 10.35L11.05 11.05M2.95 11.05L3.65 10.35M10.35 3.65L11.05 2.95",
        ),
      );

    case "dark":
      return frame(h, 14, className).children(
        h.path.attr("d", "M11.75 8.5A5 5 0 1 1 5.5 2.25A4 4 0 0 0 11.75 8.5Z"),
      );

    case "grid":
      return frame(h, 14, className).children(
        h.rect.attrs({ x: "1.75", y: "1.75", width: "10.5", height: "10.5" }),
        h.path.attr("d", "M5.25 1.75V12.25M8.75 1.75V12.25M1.75 5.25H12.25M1.75 8.75H12.25"),
      );
  }
};
