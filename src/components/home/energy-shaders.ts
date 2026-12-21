// Approved flow and particle structure with Glacier Glass optical shading.
export const VS = `
attribute vec4 aSeed;            // xyz = point on unit sphere, w = random
uniform float uT, uScale, uSize, uPass;
varying float vA; varying float vR; varying float vP;
vec3 h3(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return -1.+2.*fract(sin(p)*43758.5453123);}
float gn(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(mix(dot(h3(i),f),dot(h3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(h3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(h3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
            mix(mix(dot(h3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(h3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(h3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(h3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}
vec3 shiftA(){return vec3(.16,.09,-.12)*uT;}
vec3 shiftB(){return vec3(-.07,.13,.15)*uT;}
float fld(vec3 p,vec3 w){return gn(p*1.45+w+shiftA())+.4*gn(p*3.+shiftB());}
float psi(vec3 p,vec3 w){return gn(p*1.2+w*.7+shiftB()+vec3(4.,2.,9.));}
void main(){
  vec3 p=aSeed.xyz; float r=aSeed.w;
  vec3 w=.9*vec3(gn(p*.9+shiftA()+3.),gn(p*.9-shiftB()+7.),gn(p*.9+shiftA()*.5+11.));
  const float e=.03;
  float kk=.18+.55*fract(r*13.7);                // partial convergence -> soft bands, not hairlines
  for(int k=0;k<6;k++){
    vec3 n=normalize(p);
    float f0=fld(p,w);
    vec3 g=vec3(fld(p+vec3(e,0,0),w)-f0,fld(p+vec3(0,e,0),w)-f0,fld(p+vec3(0,0,e),w)-f0)/e;
    g-=n*dot(g,n);
    vec3 v=-kk*f0*g/(dot(g,g)+.06);              // Newton step toward the zero-lines of the field
    float l=length(v); if(l>.3) v*=.3/l;
    float s0=psi(p,w);
    vec3 gs=vec3(psi(p+vec3(e,0,0),w)-s0,psi(p+vec3(0,e,0),w)-s0,psi(p+vec3(0,0,e),w)-s0)/e;
    v+=cross(n,gs)*.075;                         // swirl along the surface
    p=normalize(p+v);
  }
  float rad=1.+(fract(r*7.13)-.5)*.035;
  vec3 q=p*rad;
  float front=q.z*.5+.5;                      // 1 = facing viewer
  float rim=pow(1.-abs(p.z),3.);
  vA=(.5+.5*front)*(.8+.35*rim);
  vR=r; vP=uPass;
  gl_Position=vec4(q.xy*.76,-q.z*.1,1.);
  gl_PointSize=uSize*uScale*(uPass>.5?(.8+.6*fract(r*3.7)):(.9+.8*fract(r*5.3)));
}`;
// Premultiplied glacier pigments remain visible on pearl-white without colour inversion.
export const FS = `
precision mediump float;
varying float vA; varying float vR; varying float vP;
void main(){
  float d=length(gl_PointCoord-.5); if(d>.5) discard;
  vec3 colour; float a;
  if(vP>.5){ a=exp(-d*d*9.)*.006*vA; colour=vec3(.20,.57,.72); }
  else{ a=(1.-smoothstep(.2,.5,d))*.44*vA; colour=mix(vec3(.025,.32,.49),vec3(.17,.68,.82),fract(vR*9.1)*fract(vR*9.1)); }
  gl_FragColor=vec4(colour*a,a);
}`;
