import * as THREE from 'three';

/** Standalone asset review transport; the clip contains skeletal tracks only. */
export class PoseSequence {
 constructor(model,animations,metadata,canvas){
  this.canvas=canvas;this.metadata=metadata;this.duration=metadata.duration;this.time=5.8;this.playing=false;
  const clip=animations.find(clip=>clip.name==='BodybuildingFlow');if(!clip)throw Error('A sequência de poses não foi encontrada.');
  this.mixer=new THREE.AnimationMixer(model);this.action=this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat,Infinity);this.action.play();
  this.input=document.getElementById('pose-time');this.input.max=String(this.duration);this.output=document.getElementById('pose-name');this.button=document.getElementById('pose-play');
  this.button.addEventListener('click',()=>{this.playing=!this.playing;this.updateControls();});
  this.input.addEventListener('input',()=>{this.time=Number(this.input.value);this.playing=false;this.apply();this.onSeek?.();});
  document.querySelectorAll('button[data-pose-time]').forEach(button=>button.addEventListener('click',()=>{this.time=Number(button.dataset.poseTime);this.playing=false;this.apply();this.onSeek?.();}));
  this.reduced=matchMedia('(prefers-reduced-motion: reduce)');this.button.disabled=this.reduced.matches;this.reduced.addEventListener('change',()=>{this.button.disabled=this.reduced.matches;if(this.reduced.matches){this.playing=false;this.updateControls();}});
  document.getElementById('pose-control').hidden=false;this.apply();
 }
 label(){const t=this.time;return t<3?'Repouso':t<8?'Duplo bíceps':t<15?'Peito lateral':t<24?'Duplo bíceps · costas':t<33?'Clássica · três quartos':'Retorno ao repouso';}
 updateControls(){this.button.textContent=this.playing?'Pausar poses':'Movimentar humano';this.button.setAttribute('aria-pressed',String(this.playing));this.canvas.dataset.posePlaying=String(this.playing);}
 apply(){this.mixer.setTime(this.time);this.input.value=String(this.time);this.output.value=this.label();this.canvas.dataset.poseTime=this.time.toFixed(3);this.canvas.dataset.pose=this.label();this.updateControls();}
 tick(delta){if(!this.playing||this.reduced.matches)return;this.time=(this.time+Math.min(.05,delta))%this.duration;this.apply();}
}
