// One-shot probe after the renderer has handled a real WebGL restoration. Never called in the normal loop.
function verifyRestoredFrame(renderer) {
  const gl = renderer.getContext();
  if (gl.isContextLost() || !renderer.info.render.calls || renderer.getRenderTarget() !== null ||
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Restored framebuffer unavailable');
  // Complete the first presentation, including deferred uploads. Black is a valid colour during transitions.
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const code = gl.getError();
  if (code !== gl.NO_ERROR || gl.isContextLost()) throw new Error('Restored frame failed (GL ' + code + ')');
}
