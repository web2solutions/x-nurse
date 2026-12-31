import * as THREE from 'three';

/** Exact combined area normals, evaluated in the same draw as the changing positions. */
export class CompositionNormals {
  static async create(model) {
    const metadataResponse = await fetch(new URL('./composition-normal-metadata.json', import.meta.url));
    const response = await fetch(new URL('./composition-normal-coefficients.bin', import.meta.url));
    if (!response.ok || !metadataResponse.ok) throw new Error('Combined normal coefficients could not be loaded.');
    const metadata = await metadataResponse.json(), values = new Float32Array(await response.arrayBuffer());
    if (values.length !== metadata.width * metadata.height * 4) throw new Error('Combined normal coefficient dimensions differ.');
    return new CompositionNormals(model, metadata, values);
  }

  constructor(model, metadata, values) {
    this.mode = 'gpu-exact-composition-normals'; this.ready = true;
    this.weights = { value: new THREE.Vector3() };
    const texture = new THREE.DataTexture(values, metadata.width, metadata.height, THREE.RGBAFormat, THREE.FloatType);
    texture.minFilter = THREE.NearestFilter; texture.magFilter = THREE.NearestFilter; texture.generateMipmaps = false; texture.needsUpdate = true;
    model.traverse(mesh => {
      if (!mesh.isSkinnedMesh || !mesh.geometry.morphAttributes.position?.length) return;
      if (!mesh.geometry.attributes._composition_group) throw new Error('Combined normals require the actual welded surface group.');
      this.mesh ??= mesh;
      delete mesh.geometry.morphAttributes.normal;
      const material = mesh.material, previous = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.onBeforeCompile = shader => {
        previous.call(material, shader);
        shader.uniforms.uCompositionNormals = { value: texture }; shader.uniforms.uCompositionWeights = this.weights;
        shader.vertexShader = `attribute float _composition_group;uniform sampler2D uCompositionNormals;uniform vec3 uCompositionWeights;
          vec3 compositionCoefficient(int term){int index=int(_composition_group+.5)*10+term;return texelFetch(uCompositionNormals,ivec2(index%${metadata.width},index/${metadata.width}),0).xyz;}
          \n` + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <morphnormal_vertex>', `#include <morphnormal_vertex>
          vec3 cw=uCompositionWeights;
          vec3 compositionNormal=compositionCoefficient(0)+cw.x*compositionCoefficient(1)+cw.y*compositionCoefficient(2)+cw.z*compositionCoefficient(3);
          compositionNormal+=cw.x*cw.x*compositionCoefficient(4)+cw.x*cw.y*compositionCoefficient(5)+cw.x*cw.z*compositionCoefficient(6);
          compositionNormal+=cw.y*cw.y*compositionCoefficient(7)+cw.y*cw.z*compositionCoefficient(8)+cw.z*cw.z*compositionCoefficient(9);
          objectNormal=length(compositionNormal)>.000001?normalize(compositionNormal):objectNormal;
        `);
      };
      material.customProgramCacheKey = () => key + '-gpu-exact-composition-area-normals'; material.needsUpdate = true;
    });
    this.update();
  }

  update() {
    const weights = this.mesh.morphTargetInfluences;
    this.weights.value.set(weights[0], weights[1], weights[2]);
  }
}
