import * as THREE from 'three';

/** Use the same local pigment, pores and occlusion treatment across the existing join. */
export class NeckSurfaceContinuity {
  constructor(model) {
    model.traverse(node => {
      if (!node.isSkinnedMesh || !['HumanSkin', 'HumanHead'].includes(node.material.name)) return;
      const material = node.material, previous = material.onBeforeCompile, key = material.customProgramCacheKey();
      material.onBeforeCompile = shader => {
        previous.call(material, shader);
        shader.vertexShader = 'varying vec3 vContinuousNeckPoint;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vContinuousNeckPoint=position;');
        shader.fragmentShader = `varying vec3 vContinuousNeckPoint;
          float continuousNeckHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
          float continuousNeckNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(continuousNeckHash(i),continuousNeckHash(i+vec3(1,0,0)),f.x),mix(continuousNeckHash(i+vec3(0,1,0)),continuousNeckHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(continuousNeckHash(i+vec3(0,0,1)),continuousNeckHash(i+vec3(1,0,1)),f.x),mix(continuousNeckHash(i+vec3(0,1,1)),continuousNeckHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
          vec3 continuousNeckPoreNormal(vec3 n,vec3 p,vec3 v){float h=continuousNeckNoise(p*3600.0)*.000007;vec3 sx=dFdx(-v),sy=dFdy(-v),r1=cross(sy,n),r2=cross(n,sx);float determinant=dot(sx,r1);vec3 gradient=sign(determinant)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(determinant)*n-gradient);}
        ` + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          float continuousNeckMask=smoothstep(.758,.781,vContinuousNeckPoint.y)*(1.0-smoothstep(.805,.824,vContinuousNeckPoint.y))*(1.0-smoothstep(.056,.082,abs(vContinuousNeckPoint.x)));
          float neckGrain=continuousNeckNoise(vContinuousNeckPoint*2600.0)-.5;
          float neckMottling=continuousNeckNoise(vContinuousNeckPoint*145.0)-.5;
          vec3 neckPigment=vec3(.357,.151,.088)*(1.0+.025*neckMottling+.018*neckGrain);
          diffuseColor.rgb=mix(diffuseColor.rgb,neckPigment,continuousNeckMask);
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
          roughnessFactor=mix(roughnessFactor,.62+neckGrain*.08,continuousNeckMask);
          normal=normalize(mix(normal,continuousNeckPoreNormal(nonPerturbedNormal,vContinuousNeckPoint,vViewPosition),continuousNeckMask));
          #include <lights_physical_fragment>
        `);
        const occlusion = THREE.ShaderChunk.aomap_fragment.replace(/(float ambientOcclusion\s*=\s*[^;]+;)/, '$1\n ambientOcclusion=mix(ambientOcclusion,1.0,continuousNeckMask);');
        shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', occlusion);
      };
      material.customProgramCacheKey = () => key + '-continuous-neck-surface-v2';
      material.needsUpdate = true;
    });
  }
}
