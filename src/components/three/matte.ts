import * as THREE from 'three';

/** Rolls the brightest values off towards white. Everything below the knee is left alone. */
export const softenWhites = (knee: number): THREE.Material['onBeforeCompile'] => {
  const at = knee.toFixed(3);
  return (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      /* glsl */ `
    vec3 over = max(gl_FragColor.rgb - ${at}, 0.0) / (1.0 - ${at});
    gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(${at})) + (1.0 - ${at}) * (1.0 - exp(-over));
    `,
    );
  };
};
