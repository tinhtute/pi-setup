// Post-process for docs/images/credentials.tldraw, re-run after every `tl.sh draw`:
//   bash ~/.agents/skills/tldraw-diagram/scripts/tl.sh exec docs/images/credentials.tldraw docs/images/credentials.post.js
// All six connectors are vertical (check-connectors.js: through=none), so only the
// font switch is needed — the draw face does not carry the symbols these labels use.

const ids = editor.getCurrentPageShapeIds();
for (const shapeId of ids) {
  const shape = editor.getShape(shapeId);
  if (shape && shape.props && 'font' in shape.props) {
    editor.updateShape({ id: shapeId, type: shape.type, props: { font: 'sans' } });
  }
}
return 'ok';
