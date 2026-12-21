// Post-process for docs/images/setup.tldraw, re-run after every `tl.sh draw`:
//   bash ~/.agents/skills/tldraw-diagram/scripts/tl.sh exec docs/images/setup.tldraw docs/images/setup.post.js
// (the offline API does not save the file; click the app window to flush it)

// 1. Route the one diagonal (cfg_live -> others) as an elbow leaving the bottom
//    of cfg_live and entering the top of others.
const id = 'shape:arr_cfg_live_others';
editor.updateShape({ id, type: 'arrow', props: { kind: 'elbow' } });
for (const b of editor.getBindingsFromShape(id, 'arrow')) {
  const anchor = b.props.terminal === 'start' ? { x: 0.5, y: 1 } : { x: 0.5, y: 0 };
  editor.updateBinding({ id: b.id, type: 'arrow', props: { normalizedAnchor: anchor, isPrecise: true, snap: 'edge' } });
}

// 2. The draw face does not carry the diacritics and symbols these labels use.
const ids = editor.getCurrentPageShapeIds();
for (const shapeId of ids) {
  const shape = editor.getShape(shapeId);
  if (shape && shape.props && 'font' in shape.props) {
    editor.updateShape({ id: shapeId, type: shape.type, props: { font: 'sans' } });
  }
}
return 'ok';
