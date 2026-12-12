/** Keep MSAA on the main view. Pixel density is bounded independently of camera math. */
export const QUALITY = Object.freeze({
  desktopDpr: 1.6, touchDpr: 1.65,
  desktopPixels: 2800000, touchPixels: 1500000,
  particles: 448, reflectionWidth: 256, reflectionHeight: 128,
  sideDesktopHz: 18, sideTouchHz: 14, maxBubbles: 8,
});
export function pixelRatio(deviceRatio=1,touch=false,width=1,height=1) {
  const budget=touch?QUALITY.touchPixels:QUALITY.desktopPixels;
  return Math.min(Math.max(1,deviceRatio),touch?QUALITY.touchDpr:QUALITY.desktopDpr,
    Math.sqrt(budget/Math.max(1,width*height)));
}
export function sideTargetSize(width,height) {
  const ratio=Math.min(1,530/width,860/height);
  return [Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio))];
}
