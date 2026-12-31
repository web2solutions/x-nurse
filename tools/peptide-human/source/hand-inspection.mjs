/** Explicit review aid: retain posed hand meshes and inspect only the selected hand. */
export class HandInspection {
  constructor(stage) {
    this.stage = stage;
    this.side = { value: 0 };
    this.patched = new WeakSet();
    const field = document.querySelector('#inspection-material')?.closest('fieldset');
    if (!field) return;
    const label = document.createElement('label');
    this.input = document.createElement('input');
    this.input.type = 'checkbox'; this.input.id = 'inspection-isolate-hands';
    label.append(this.input, ' Isolar mão para inspeção'); field.append(label);
    this.originalVisibility = new Map(); this.hands = [];
    stage.model.traverse(node => {
      if (!node.isMesh) return;
      this.originalVisibility.set(node, node.visible);
      if (node.userData.reviewMaterialName !== 'HandSkin') return;
      node.frustumCulled = false;
      this.hands.push(node);
    });
  }

  patch(material) {
    if (this.patched.has(material)) return;
    const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      previous.call(material, shader);
      shader.uniforms.uReviewHandSide = this.side;
      shader.vertexShader = 'varying float vReviewRestSide;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vReviewRestSide=position.x;');
      shader.fragmentShader = 'uniform float uReviewHandSide;varying float vReviewRestSide;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if(uReviewHandSide!=0.0&&uReviewHandSide*vReviewRestSide<0.0)discard;');
    };
    material.customProgramCacheKey = () => key + '-selected-hand-inspection-v2';
    material.needsUpdate = true; this.patched.add(material);
  }

  update() {
    const isolated = Boolean(this.input?.checked && this.stage.view.startsWith('hands'));
    this.stage.canvas.dataset.inspectionIsolated = String(isolated);
    if (!this.input) return;
    this.side.value = isolated ? (this.stage.view === 'hands-right' ? -1 : 1) : 0;
    if (isolated !== this.isolated) {
      for (const [node, original] of this.originalVisibility) node.visible = isolated ? node.userData.reviewMaterialName === 'HandSkin' : original;
      this.stage.renderer.shadowMap.needsUpdate = true;
      this.isolated = isolated;
    }
    for (const hand of this.hands) this.patch(hand.material);
    const groom = this.stage.hair?.groom?.mesh;
    if (groom) groom.visible = !isolated && (document.querySelector('#inspection-hair')?.checked ?? true);
  }
}
