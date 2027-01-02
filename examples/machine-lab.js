// Synthetic SI reference cases. No personal data, project or file access.
const gearMesh={module:.002,driver:20,driven:40,pressureDeg:20,torque:1,phase:.25}
const {torque,...geometry}=gearMesh
const drive={J1:.0001,J2:.0004,stiffness:10000,damping:2,gap:.0001,torque:.05,load:.02,hz:12000,steps:1200,every:12}
const mesh={shape:[5,4,3],dx:.01}
const filled=v=>Array(60).fill(v)
const field={field:100,muR:filled(1).map((_,i)=>i%5===2?3:1)}
const electric={epsilonR:filled(2),charge:filled(0),fixed:[[0,0],[59,10]]}
const launch={particles:[{id:'p',mass:1,charge:.0001,position:[.02,.015,.01],velocity:[.001,0,0]}],hz:1000,steps:100,every:10}
const calibration={area:.0001,length:.1,elasticCount:3,samples:[[0,0],[.00005,50],[.0001,100],[.002,0]]}
const z=[0,0,0]
const specimen={nodes:[z,[.1,0,0],[.2,0,0]],bonds:[[0,1],[1,2]],area:.0001,
 frames:[.0001,.0005,.0005,.001].map(x=>[z,z,[x,0,0]])}
const material={young:1e9,strength:1e6,toughness:1000}
const release={velocities:[[0,0,0],[0,.1,0],[.1,.2,0]],masses:[1,1,1],partIds:[1,2,3],seconds:.2,fps:60,scale:1000}
export const examples={
 gearMesh,backlash:{...drive,r1:.02,r2:.04},pair:{geometry,drive},
 piston:{motor:{resistance:2,inductance:.025,k:.12,inertia:.00015,friction:.001},crank:{radius:.012,length:.05},
  mass:.1,friction:1,load:1,voltage:1.1,hz:2400,steps:2400,every:20},
 solid:{nodes:[z,[1,0,0],[0,1,0],[0,0,1]],cells:[[0,1,2,3]],young:1e6,poisson:.25,
  fixed:[[true,true,true],[false,true,true],[false,false,true],[false,false,false]],forces:[z,z,z,[0,0,10]]},
 heat:{nodes:[{capacity:5,initial:300,area:.01,convection:5,emissivity:.8,resistance:2,alpha:.004,current:2},
  {capacity:10,initial:300,area:.02,convection:10,emissivity:.7}],links:[[0,1,.5]],ambient:300,hz:5,steps:300,every:10},
 fluid:{nx:64,ny:32,dx:.001,dt:.0001,viscosity:.001,acceleration:.2,steps:250,obstacle:{x:20,y:16,radius:4}},
 aero:{span:4,rootChord:.8,tipChord:.4,twistDeg:-2,alphaDeg:5,speed:20,density:1.225,stations:15},
 magnet:{...mesh,...field},dielectric:{...mesh,...electric},
 gridFlight:{...mesh,...launch,E:filled(z),B:filled([0,0,1])},
 coupledField:{...mesh,...launch,electric,magnetic:field},
 calibration,fracture:{...specimen,...material},cohesive:{...specimen,...material},
 damage:{nodes:specimen.nodes,bonds:specimen.bonds,area:specimen.area,...material,masses:[1,1,1],
  velocities:[z,z,[1,0,0]],hz:4000,steps:100,every:2},
 fragments:{groups:[[0,1],[2]],positions:specimen.nodes,...release},
 rupture:{test:calibration,specimen,release},
 shadeSurface:{normal:[0,0,1],view:[0,0,1],light:[1,0,1],color:[.9,.45,.12],roughness:.4,metal:.85},
 interfaceRay:{direction:[0,0,-1],normal:[0,0,1],iorFrom:1,iorTo:1.5}
}
