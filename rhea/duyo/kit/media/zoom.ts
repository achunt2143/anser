/** A picture on the screen: how much larger than it fits, and how far its middle is from the middle of the screen. */
export interface Zoom {
  scale: number;
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}

export const WHOLE: Zoom = { scale: 1, x: 0, y: 0 };
/** As far as one can look into a picture: twice as close as its own pixels, and four times at least. */
export const closest = (picture: Size, fitted: Size): number => Math.max(4, (picture.width / Math.max(1, fitted.width)) * 2);

/** As large as it can be without a part of it being outside. A small picture is not made larger than twice its size. */
export function fit(picture: Size, screen: Size): Size {
  if (!picture.width || !picture.height) return { width: 0, height: 0 };
  const scale = Math.min(screen.width / picture.width, screen.height / picture.height, 2);
  return { width: picture.width * scale, height: picture.height * scale };
}

/** No further than its edge at the edge of the screen; in the middle where it is smaller than the screen. */
export function inside({ scale, x, y }: Zoom, fitted: Size, screen: Size): Zoom {
  const [across, down] = [Math.max(0, (fitted.width * scale - screen.width) / 2), Math.max(0, (fitted.height * scale - screen.height) / 2)];
  // `+ 0`: no -0
  return { scale, x: Math.min(across, Math.max(-across, x)) + 0, y: Math.min(down, Math.max(-down, y)) + 0 };
}

/** Larger or smaller around a point, which stays where it is. The point is measured from the middle of the screen. */
export function around(zoom: Zoom, scale: number, point: { x: number; y: number }): Zoom {
  const by = scale / zoom.scale;
  return { scale, x: point.x - (point.x - zoom.x) * by, y: point.y - (point.y - zoom.y) * by };
}
