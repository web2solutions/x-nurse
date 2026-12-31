import {Float32BufferAttribute} from 'three';
/** Regional blending limits shoulder bulges and keeps calibrated finger contact on LBS. */
export function preserveJointVolume(model){
  const seen=new Set();
  model.traverse(node=>{
    if(!node.isSkinnedMesh||seen.has(node.material))return;seen.add(node.material);
    if(['HandSkin','HeadSkin','HumanHead'].includes(node.material.name))return;
    const material=node.material,previous=material.onBeforeCompile,key=material.customProgramCacheKey(),positions=node.geometry.attributes.position;
    const smooth=(x,a,b)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    const blend=Array.from({length:positions.count},(_,i)=>{const x=Math.abs(positions.getX(i)),y=positions.getY(i);const elbow=smooth(x,.17,.22)*(1-smooth(x,.27,.315))*smooth(y,.65,.71)*(1-smooth(y,.80,.83));const shoulder=.30*smooth(x,.075,.100)*(1-smooth(x,.16,.20))*smooth(y,.69,.72)*(1-smooth(y,.785,.815));return Math.max(elbow,shoulder);});
    node.geometry.setAttribute('_dq_blend',new Float32BufferAttribute(blend,1));
    material.onBeforeCompile=shader=>{
      previous(shader);
      shader.vertexShader=`
      attribute float _dq_blend;
      #ifdef USE_SKINNING
      vec4 rigidQuaternion(mat4 m){
        float uniformScale=length(m[0].xyz);m[0].xyz/=uniformScale;m[1].xyz/=uniformScale;m[2].xyz/=uniformScale;
        float trace=m[0][0]+m[1][1]+m[2][2];vec4 q;
        if(trace>0.0){float s=sqrt(trace+1.0)*2.0;q=vec4((m[1][2]-m[2][1])/s,(m[2][0]-m[0][2])/s,(m[0][1]-m[1][0])/s,.25*s);}
        else if(m[0][0]>m[1][1]&&m[0][0]>m[2][2]){float s=sqrt(1.0+m[0][0]-m[1][1]-m[2][2])*2.0;q=vec4(.25*s,(m[1][0]+m[0][1])/s,(m[2][0]+m[0][2])/s,(m[1][2]-m[2][1])/s);}
        else if(m[1][1]>m[2][2]){float s=sqrt(1.0+m[1][1]-m[0][0]-m[2][2])*2.0;q=vec4((m[1][0]+m[0][1])/s,.25*s,(m[2][1]+m[1][2])/s,(m[2][0]-m[0][2])/s);}
        else{float s=sqrt(1.0+m[2][2]-m[0][0]-m[1][1])*2.0;q=vec4((m[2][0]+m[0][2])/s,(m[2][1]+m[1][2])/s,.25*s,(m[0][1]-m[1][0])/s);}return normalize(q);
      }
      vec4 dualPart(vec4 q,vec3 t){return .5*vec4(q.w*t+cross(t,q.xyz),-dot(t,q.xyz));}
      vec3 rigidRotate(vec4 q,vec3 v){return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
      #endif
      `+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <skinbase_vertex>',`#include <skinbase_vertex>
        #ifdef USE_SKINNING
        vec4 realQ=vec4(0.0,0.0,0.0,1.0);vec3 rigidTranslation=vec3(0.0);
        if(_dq_blend>.001){
        vec4 qx=rigidQuaternion(boneMatX),qy=rigidQuaternion(boneMatY),qz=rigidQuaternion(boneMatZ),qw=rigidQuaternion(boneMatW);
        vec4 referenceQ=qx;if(skinWeight.y>skinWeight.x)referenceQ=qy;if(skinWeight.z>max(skinWeight.x,skinWeight.y))referenceQ=qz;if(skinWeight.w>max(max(skinWeight.x,skinWeight.y),skinWeight.z))referenceQ=qw;
        vec4 dqWeights=skinWeight*vec4(dot(referenceQ,qx)<0.0?-1.0:1.0,dot(referenceQ,qy)<0.0?-1.0:1.0,dot(referenceQ,qz)<0.0?-1.0:1.0,dot(referenceQ,qw)<0.0?-1.0:1.0);
        realQ=qx*dqWeights.x+qy*dqWeights.y+qz*dqWeights.z+qw*dqWeights.w;
        vec4 dualQ=dualPart(qx,boneMatX[3].xyz)*dqWeights.x+dualPart(qy,boneMatY[3].xyz)*dqWeights.y+dualPart(qz,boneMatZ[3].xyz)*dqWeights.z+dualPart(qw,boneMatW[3].xyz)*dqWeights.w;
        float dqLength=length(realQ);realQ/=dqLength;dualQ/=dqLength;dualQ-=realQ*dot(realQ,dualQ);
        rigidTranslation=2.0*(realQ.w*dualQ.xyz-dualQ.w*realQ.xyz+cross(realQ.xyz,dualQ.xyz));
        }
        #endif`);
      shader.vertexShader=shader.vertexShader.replace('#include <skinnormal_vertex>',`
        #ifdef USE_SKINNING
          vec3 sourceNormal=objectNormal;
          #ifdef USE_TANGENT
            vec3 sourceTangent=objectTangent;
          #endif
        #endif
        #include <skinnormal_vertex>
        #ifdef USE_SKINNING
          if(_dq_blend>.001){
          vec3 volumeNormal=(bindMatrixInverse*vec4(rigidRotate(realQ,(bindMatrix*vec4(sourceNormal,0.0)).xyz),0.0)).xyz;
          objectNormal=normalize(mix(objectNormal,volumeNormal,_dq_blend));
          #ifdef USE_TANGENT
            objectTangent=normalize(mix(objectTangent,(bindMatrixInverse*vec4(rigidRotate(realQ,(bindMatrix*vec4(sourceTangent,0.0)).xyz),0.0)).xyz,_dq_blend));
          #endif
          }
        #endif`);
      shader.vertexShader=shader.vertexShader.replace('#include <skinning_vertex>',`
        #ifdef USE_SKINNING
          vec3 rigidPoint=vec3(0.0);if(_dq_blend>.001)rigidPoint=rigidRotate(realQ,(bindMatrix*vec4(transformed,1.0)).xyz*length(boneMatX[0].xyz))+rigidTranslation;
        #endif
        #include <skinning_vertex>
        #ifdef USE_SKINNING
          if(_dq_blend>.001)transformed=mix(transformed,(bindMatrixInverse*vec4(rigidPoint,1.0)).xyz,_dq_blend);
        #endif`);
    };
    material.customProgramCacheKey=()=>key+'-regional-skinning-v6';material.needsUpdate=true;
  });
}
