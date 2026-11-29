// Apply before React renders so login, operators, modals and every route agree.
const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
if (viewport) viewport.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
const isTouch = () => navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
const stopGesture = (event: Event) => { if (isTouch() && event.cancelable) event.preventDefault(); };
const stopPinch = (event: TouchEvent) => { if (event.touches.length > 1) stopGesture(event); };
const stopMobileWheelZoom = (event: WheelEvent) => { if (event.ctrlKey) stopGesture(event); };
for (const name of ['gesturestart','gesturechange','gestureend']) document.addEventListener(name,stopGesture,{passive:false});
document.addEventListener('touchmove',stopPinch,{passive:false});
document.addEventListener('wheel',stopMobileWheelZoom,{passive:false});
// Single-finger taps and scrolls stay native; do not suppress touchend on controls.
if (import.meta.hot) import.meta.hot.dispose(() => {
  for (const name of ['gesturestart','gesturechange','gestureend']) document.removeEventListener(name,stopGesture);
  document.removeEventListener('touchmove',stopPinch);
  document.removeEventListener('wheel',stopMobileWheelZoom);
});
