Three.js 0.182.0, MIT license. The two JavaScript files are unmodified files
from the pinned npm package's build/ directory. Keep LICENSE with this copy.

Refresh only when intentionally upgrading and testing the dependency:

    cp node_modules/three/build/three.module.min.js public/vendor/three/
    cp node_modules/three/build/three.core.min.js public/vendor/three/

The 3D module is loaded on demand. The existing 2D renderer remains available
without loading Three.js.
