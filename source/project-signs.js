import { Vector3 } from 'three';

export function createSignProjection(camera, canvas, signs) {
  const corners = Array.from({length:4}, () => new Vector3());
  const current = new Vector3();
  return function projectSigns() {
    const viewport = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    const cutoff = -camera.near * 1.01;
    const obstacles = [];
    for (const sign of signs) {
      if (!sign.visible || !sign.parent.visible) continue;
      const {width,height} = sign.geometry.parameters;
      sign.updateWorldMatrix(true,false);
      corners[0].set(-width / 2,-height / 2,0);
      corners[1].set(width / 2,-height / 2,0);
      corners[2].set(width / 2,height / 2,0);
      corners[3].set(-width / 2,height / 2,0);
      for (const point of corners) point.applyMatrix4(sign.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
      function include(point) {
        current.copy(point).applyMatrix4(camera.projectionMatrix);
        x0=Math.min(x0,current.x);x1=Math.max(x1,current.x);
        y0=Math.min(y0,current.y);y1=Math.max(y1,current.y);
      }
      for (let i=0;i<4;i++) {
        const from=corners[i], to=corners[(i+1)%4];
        if (from.z <= cutoff) include(from);
        if ((from.z <= cutoff) !== (to.z <= cutoff)) {
          current.copy(from).lerp(to,(cutoff-from.z)/(to.z-from.z));
          include(current);
        }
      }
      if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) continue;
      obstacles.push({
        left:viewport.left+(Math.max(-1,x0)+1)*viewport.width/2,
        right:viewport.left+(Math.min(1,x1)+1)*viewport.width/2,
        top:viewport.top+(1-Math.min(1,y1))*viewport.height/2,
        bottom:viewport.top+(1-Math.max(-1,y0))*viewport.height/2,
      });
    }
    return obstacles;
  };
}
