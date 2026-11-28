/** Browser-independent decoding. Camera frames stay on this device. */
export function startGenesisCamera(video: HTMLVideoElement, onCode: (code: string) => void, onError: (message: string) => void) {
  let stopped = false;
  let stream: MediaStream | undefined;
  let controls: { stop: () => void } | undefined;
  const stop = () => {
    stopped = true;
    controls?.stop();
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  };
  void (async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Error("Open the HTTPS app link to use your camera.");
    const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
    if (stopped) return;
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    if (stopped) { stream.getTracks().forEach(track => track.stop()); return; }
    const reader = new BrowserMultiFormatOneDReader(undefined, { delayBetweenScanAttempts: 150, delayBetweenScanSuccess: 500 });
    controls = await reader.decodeFromStream(stream, video, (result, _error, current) => {
      if (stopped || !result) return;
      current.stop();
      const code = result.getText();
      stop();
      onCode(code);
    });
    if (stopped) controls.stop();
  })().catch(error => {
    if (stopped) return;
    stop();
    const name = error instanceof Error ? error.name : "";
    onError(name === "NotAllowedError" ? "Camera permission is blocked. Allow camera access in your browser settings, then try again." : name === "NotFoundError" ? "No camera found. Connect a camera or type the barcode." : name === "NotReadableError" ? "Camera is busy. Close other apps using it, then try again." : error instanceof Error ? error.message : "Unable to start camera. Please try again.");
  });
  return stop;
}
