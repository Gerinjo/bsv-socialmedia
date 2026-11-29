// Keep native vertical scrolling and pinch zoom; only a deliberate, single-finger
// horizontal gesture on a sheet turns a page.
export function installReaderSwipes(root, {navigate, blocked = () => false}) {
  const surface = root.ownerDocument;
  let gesture = null, suppressClickUntil = 0;
  const onPointerDown = event => {
    suppressClickUntil = 0;
    if (gesture && event.pointerType === 'touch' && event.pointerId !== gesture.id) gesture = null;
  };
  const onStart = event => {
    if (event.pointerType !== 'touch' || event.isPrimary === false || blocked()) return;
    if (!event.target.closest('#cover, #contents, #article') || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    gesture = {id:event.pointerId,x:event.clientX,y:event.clientY,started:event.timeStamp};
  };
  const onMove = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
    if (dy > 12 && dy > dx) gesture = null;
  };
  const onEnd = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const start = gesture;
    gesture = null;
    if (blocked() || event.timeStamp - start.started > 1000) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (navigate(dx < 0 ? 'next' : 'previous') !== false) suppressClickUntil = event.timeStamp + 400;
  };
  const onCancel = () => { gesture = null; };
  const onClick = event => {
    if (!suppressClickUntil || event.timeStamp > suppressClickUntil || event.detail === 0) return;
    suppressClickUntil = 0;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const capture = {capture:true,passive:true};
  surface.addEventListener('pointerdown', onPointerDown, capture);
  root.addEventListener('pointerdown', onStart, {passive:true});
  surface.addEventListener('pointermove', onMove, capture);
  surface.addEventListener('pointerup', onEnd, capture);
  surface.addEventListener('pointercancel', onCancel, capture);
  surface.addEventListener('click', onClick, true);
  return () => {
    surface.removeEventListener('pointerdown', onPointerDown, true);
    root.removeEventListener('pointerdown', onStart);
    surface.removeEventListener('pointermove', onMove, true);
    surface.removeEventListener('pointerup', onEnd, true);
    surface.removeEventListener('pointercancel', onCancel, true);
    surface.removeEventListener('click', onClick, true);
  };
}
