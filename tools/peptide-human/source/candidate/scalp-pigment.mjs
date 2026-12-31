/** Shared pigment in the same canonical coordinates on both sides of the cut. */
export const SCALP_PIGMENT_GLSL=`
float scalpHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float scalpNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(scalpHash(i),scalpHash(i+vec3(1,0,0)),f.x),mix(scalpHash(i+vec3(0,1,0)),scalpHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(scalpHash(i+vec3(0,0,1)),scalpHash(i+vec3(1,0,1)),f.x),mix(scalpHash(i+vec3(0,1,1)),scalpHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 scalpPigment(vec3 p){float mottling=scalpNoise(p*130.0),pores=scalpNoise(p*2900.0);vec3 q=p*900.0,i=floor(q),f=fract(q),center=.2+.6*vec3(scalpHash(i+vec3(3,11,7)),scalpHash(i+vec3(17,5,31)),scalpHash(i+vec3(23,37,13)));float radius=.10+.07*scalpHash(i+vec3(9,23,41)),freckles=(1.0-smoothstep(radius*.4,radius,length((f-center)*vec3(1,1.15,1))))*step(.86,scalpHash(i+vec3(43,19,3)));return vec3(.352,.147,.082)*(.94+.12*mottling+.035*(pores-.5)-.16*freckles);}
vec3 scalpPoreNormal(vec3 n,vec3 p,vec3 viewPosition){float h=scalpNoise(p*3900.0)*.000008;vec3 sx=dFdx(-viewPosition),sy=dFdy(-viewPosition),r1=cross(sy,n),r2=cross(n,sx);float determinant=dot(sx,r1);vec3 gradient=sign(determinant)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(determinant)*n-gradient);}
`;
