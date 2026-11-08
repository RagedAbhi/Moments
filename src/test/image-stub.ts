/**
 * happy-dom never loads images, so every <img> reads as `complete` with a width of 0, which looks like
 * an image that already failed. A real image still loading has `complete === false`. Returns an undo function.
 */
export function stubImageComplete(complete: boolean): () => void {
  const original = Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    "complete",
  );
  Object.defineProperty(HTMLImageElement.prototype, "complete", {
    configurable: true,
    get: () => complete,
  });
  return () => {
    if (original)
      Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    else
      delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)
        .complete;
  };
}
