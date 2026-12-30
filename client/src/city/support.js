let answer;
export function canDraw3D() {
  if (answer === undefined) {
    try { answer = Boolean(document.createElement('canvas').getContext('webgl2')); } catch { answer = false; }
  }
  return answer;
}
