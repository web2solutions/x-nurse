import * as THREE from 'three';

/** Optional local review tools. They are absent from the normal presentation. */
export function installSurfaceInspector(stage){
  if(new URLSearchParams(location.search).get('inspect')!=='1')return;
  const field=document.createElement('fieldset');
  field.style.cssText='position:absolute;right:34px;top:185px;z-index:20;width:180px;padding:12px;border:1px solid #34434c;border-radius:12px;background:#101a22ee;font:12px system-ui;color:#dce5e8';
  field.innerHTML='<legend>Inspeção da superfície</legend><label>Material <select id="inspection-material"><option value="pbr">PBR</option><option value="albedo">Albedo</option><option value="clay">Argila</option><option value="normals">Normais</option></select></label><label style="display:block;margin-top:10px"><input id="inspection-hair" type="checkbox" checked> Cabelo</label><label style="display:block;margin-top:8px"><input id="inspection-shadows" type="checkbox" checked> Sombras</label>';
  document.querySelector('main').append(field);
  const originals=new Map();stage.model.traverse(node=>{if(node.isSkinnedMesh)originals.set(node,node.material);});
  const material=field.querySelector('#inspection-material');
  material.addEventListener('change',()=>{
    for(const [node,original] of originals){
      if(node.material!==original)node.material.dispose();
      node.material=material.value==='albedo'?new THREE.MeshBasicMaterial({map:original.map,color:original.color,side:original.side}):material.value==='clay'?new THREE.MeshStandardMaterial({color:0x969ba0,roughness:.65,side:original.side}):material.value==='normals'?new THREE.MeshNormalMaterial({side:original.side}):original;
    }
    stage.canvas.dataset.inspectionMaterial=material.value;
  });
  field.querySelector('#inspection-hair').addEventListener('change',event=>{stage.hair.groom.mesh.visible=event.target.checked;stage.canvas.dataset.inspectionHair=String(event.target.checked);});
  field.querySelector('#inspection-shadows').addEventListener('change',event=>{stage.renderer.shadowMap.enabled=event.target.checked;stage.model.traverse(node=>{if(node.isMesh)node.material.needsUpdate=true;});stage.canvas.dataset.inspectionShadows=String(event.target.checked);});
  stage.canvas.dataset.inspectionMaterial='pbr';stage.canvas.dataset.inspectionHair='true';stage.canvas.dataset.inspectionShadows='true';
}
