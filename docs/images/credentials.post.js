// Post-process for docs/images/credentials.tldraw, re-run after every `tl.sh draw`:
//   bash ~/.agents/skills/tldraw-diagram/scripts/tl.sh exec docs/images/credentials.tldraw docs/images/credentials.post.js
// (the offline API does not save the file; click the app window to flush it)
//
// All six connectors are vertical (check-connectors.js: through=none), and the
// labels keep tldraw's handwriting face (Shantell Sans, `font: 'draw'`) — its
// woff2 carries every symbol used here (● · → … — ~ *), checked before keeping it.
// So there is nothing to post-process; the file exists so the workflow is the
// same for both diagrams.

return 'ok';
