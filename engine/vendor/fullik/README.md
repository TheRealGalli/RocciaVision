# Planar solver provenance

The compiled solver.js exports Chain2D, Bone2D and V2. Loaded on demand by solve_chain only. Its inputs are from [lo-th/fullik at 08854fb](https://github.com/lo-th/fullik/tree/08854fbad90b466ef8a5f206175d6fed6a641011), package version 2.0.0, and [three 0.180.0](https://github.com/mrdoob/three.js/tree/r180). Both MIT notices accompany the bundle. This is a reduced build of the upstream modules, with no rendering code, UI or remote dependency.

To reproduce, use a temporary directory containing the pinned Fullik src directory. Include src/constants.js, src/core/Bone2D.js, src/core/Chain2D.js, src/core/Joint2D.js, src/core/Tools.js and src/math/Math.js. Install three@0.180.0 and esbuild@0.28.2 in the temporary directory. From that directory run

```sh
cat > entry.js <<'EOF'
export {Bone2D} from './src/core/Bone2D.js'
export {Chain2D} from './src/core/Chain2D.js'
export {Vector2 as V2} from 'three'
EOF
cat > vectors.js <<'EOF'
export {Vector2} from './node_modules/three/src/math/Vector2.js'
export {Vector3} from './node_modules/three/src/math/Vector3.js'
export {Matrix3} from './node_modules/three/src/math/Matrix3.js'
EOF
node_modules/.bin/esbuild entry.js --bundle --alias:three=./vectors.js --format=esm --outfile=solver.js
```

Update the two notices when upgrading. Run node tests/core/test-geometry-kit.js from the MCP root after substitution.
