export const smootherStep=t=>{t=Math.min(1,Math.max(0,t));return t*t*t*(t*(t*6-15)+10);};

/** Interruptible critical damping, shared by all illustrative character parameters. */
export class ParameterMotion {
  constructor(values,response=.22,bounds=[]){
    this.channels=values.map(value=>({value,target:value,velocity:0}));
    this.response=response;this.travel=null;this.bounds=bounds;
  }
  get values(){return this.channels.map(channel=>channel.value);}
  get moving(){return Boolean(this.travel)||this.channels.some(channel=>Math.abs(channel.value-channel.target)>1e-5||Math.abs(channel.velocity)>1e-5);}
  set(values,immediate=false){
    this.travel=null;
    this.channels.forEach((channel,index)=>{channel.target=values[index];if(immediate){channel.value=channel.target;channel.velocity=0;}});
  }
  travelTo(values,seconds){this.travel={from:this.values,to:values,seconds,elapsed:0};}
  pause(){this.travel=null;for(const channel of this.channels){channel.target=channel.value;channel.velocity=0;}}
  tick(delta){
    delta=Math.min(.05,Math.max(0,delta));
    if(this.travel){
      const travel=this.travel;travel.elapsed+=delta;
      const t=Math.min(1,travel.elapsed/travel.seconds),blend=smootherStep(t);
      this.channels.forEach((channel,index)=>channel.target=travel.from[index]+(travel.to[index]-travel.from[index])*blend);
      if(t===1)this.travel=null;
    }
    const omega=2/this.response,decay=Math.exp(-omega*delta);
    for(let index=0;index<this.channels.length;index++){
      const channel=this.channels[index];
      const displacement=channel.value-channel.target,term=channel.velocity+omega*displacement;
      channel.value=channel.target+(displacement+term*delta)*decay;
      channel.velocity=(channel.velocity-omega*term*delta)*decay;
      const [minimum,maximum]=this.bounds[index]??[-Infinity,Infinity];
      if(channel.value<minimum||channel.value>maximum){channel.value=Math.min(maximum,Math.max(minimum,channel.value));channel.velocity=0;}
      if(Math.abs(channel.value-channel.target)<1e-5&&Math.abs(channel.velocity)<1e-5){channel.value=channel.target;channel.velocity=0;}
    }
    return this.values;
  }
}
