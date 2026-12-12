// Pure code procedural buff aura (no external textures, fully dynamic math/particles).
// Combines a multi-layered procedural ground magic circle, ambient rising embers, and a soft pillar pulse.
registerProductEffect({
  id: 'buff-aura-code',
  name: 'Buff光环 · 纯代码程序化 (Code Aura)',
  kind: 'attached',
  play(owner) {
    attachFX(owner, 10.0, 4.0, this.draw);
  },
  draw(p, age, scale) {
    const x = p.x, y = p.y + 0.05, z = p.z;
    const t = SH.uTime.value;
    const pulse = 0.85 + 0.15 * Math.sin(t * 3.5);

    // 1. Dual-layer counter-rotating ground magic circle (SpriteBatch ground=1.0)
    // Outer rotating rune disc (Type 5: radial rays / sacred geometry)
    const rotOuter = t * 0.8;
    const radOuter = 2.4 * scale * pulse;
    FX.add.push(x, y, z, radOuter, radOuter, rotOuter, 0, 0.25, 0.85, 1.35, 0.55 * pulse, 5, 0.4, 0, 1);

    // Inner reverse-spinning ring (Type 4: smooth energetic shockwave ring)
    const rotInner = -t * 1.4;
    const radInner = 1.6 * scale;
    FX.add.push(x, y + 0.01, z, radInner, radInner, rotInner, 0, 0.5, 1.2, 1.6, 0.75, 4, 0, 0.35, 1);

    // Core ground soft light pool
    const radCore = 1.8 * scale * pulse;
    FX.add.push(x, y + 0.015, z, radCore, radCore, 0, 0, 0.15, 0.6, 1.2, 0.35, 2, 0, 0, 1);

    // 2. Upright cylindrical energy pillar (using pushLightColumn)
    const pillarH = (1.8 + 0.3 * Math.sin(t * 4.0)) * scale;
    const pillarR = 0.55 * scale;
    pushLightColumn(x, y, z, pillarR, pillarH, 0.2, 0.7, 1.4, 0.28 * pulse, 3.2, t * 0.8);

    // 3. Upright body glow halo (Billboard Type 2)
    const haloH = 1.3 * scale;
    FX.add.push(x, y + haloH * 0.5, z, 1.8 * scale, haloH * 1.4, 0, 0, 0.2, 0.65, 1.3, 0.22 * pulse, 2, 0, 0, 0);

    // 4. Floating upwards energetic motes / sparkles
    if (rnd() < 0.35) {
      const angle = rnd() * TAU;
      const dist = rr(0.15, 0.7) * scale;
      fxPart(
        x + Math.cos(angle) * dist,
        y + rr(0.1, 0.3),
        z + Math.sin(angle) * dist,
        rr(-0.15, 0.15),
        rr(0.8, 1.6),
        rr(-0.15, 0.15),
        rr(0.6, 1.1),
        rr(0.04, 0.075) * scale,
        0.3,
        1.1,
        1.8,
        { drag: 0.4, wob: 1, rise: 0.3 }
      );
    }
  },
});
