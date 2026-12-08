// ============================================================================
// game/traits/monster-traits.js — 可复用的怪物特殊机制词条库 (Composable Trait Library)
// 在 content/monsters/*.js 中通过 traits: [TRAIT.xxx(...)] 自由组合特性，零耦合！
// ============================================================================

const TRAIT = {
  // 手持火把照明（如骷髅兵、爆破兵）
  torchCarrier(chance = 1, intensity = 30, size = .36, embers = .45, glow = .8) {
    return {
      onSpawn(m) {
        if (rnd() < chance) {
          m.torch = true;
          m.flame = addFlame({ x: 0, y: -50, z: 0, size, embers, glow });
          m.lI = intensity;
        }
      },
    };
  },

  // 周期性灵体虚化，虚化期间免疫刀剑与箭矢（如幽灵）
  ghostPhase(ethDur = 1.7, solidDur = 3.0) {
    return {
      onTick(m, dt) {
        m.gT = (m.gT + dt) % (ethDur + solidDur);
        m.eth = m.gT < ethDur;
      },
      onHurt(m, hit) {
        if (!m.eth) return;
        if (hit.school === 'physical') {
          if (rnd() < .5) fxTimed(0, m.x + rr(-.2, .2), m.y + m.hitH + rr(-.2, .3), m.z + rr(-.2, .2), .5, .5, .5, .9, 1.8, .7, .18);
          hit.dodged = true;
        } else {
          hit.dmg *= .5;
        }
      },
      onDraw(m, t) {
        const sc = m.scale, a = m.eth ? .5 + .2 * Math.sin(t * 23) : .16;
        FX.add.push(m.x, m.y + .75 * sc, m.z, 2.3 * sc, 2.6 * sc, 0, 0, .25, .55, 1.2, a, 2, 0, 0, 0);
        if (m.eth && rnd() < .3) fxPart(m.x + rr(-.25, .25), m.y + rr(.1, 1.3), m.z + rr(-.25, .25), 0, rr(.3, .9), 0, rr(.3, .6), .05, .5, 1.0, 2.0, { drag: .5 });
      },
    };
  },

  // 死亡时分裂出若干只子单位（如史莱姆、木乃伊、育母蜘蛛）
  splitOnDeath(childType, count = 2) {
    return {
      onDeath(m, killInfo, ctx) {
        if (ctx.monsters.length >= 190 || !MON[childType]) return;
        for (let i = 0; i < count; i++) {
          const u = count > 1 ? i / (count - 1) * 2 - 1 : 0;
          const q = ctx.spawn(childType, {
            route: m.rid, level: m.level, rewardXp: false,
            s: Math.max(.5, m.s - .15 - .1 * Math.abs(u)),
            lat: clamp(m.lat + u * .34, -.95, .95),
            hpMul: m.hpMul,
            pop: 1,
          });
          if (q) q.kl = u * 2.2;
        }
      },
    };
  },

  // 接触卫兵立即引爆，或死亡时爆炸波及周围敌我（如爆破工兵）
  explodeOnDeath(radius = 1.7, monDmg = 46, menDmg = 30) {
    return {
      onTick(m) {
        if (m.foe) { m.hp = 0; killMonster(m, 'blast', 0, 0, null); }
      },
      onDeath(m, killInfo, ctx) {
        fxExplosion(m.x, m.y + .3, m.z, .62);
        ctx.sfx('explode', m.x, m.z, .8, rnd());
        const hitBuf = [];
        ctx.aoeMonsters(m.x, m.z, radius + 1.2, o => {
          if (o === m || o.dead || o.fly || o.hp <= 0) return;
          const d = Math.hypot(o.x - m.x, o.z - m.z);
          if (d < radius + o.rad) hitBuf.push([o, d]);
        });
        for (const [o, d] of hitBuf) {
          ctx.damageMonster(o, monDmg * (1 - .5 * d / (radius + o.rad)), 'blast', (o.x - m.x) / (d || 1), (o.z - m.z) / (d || 1), null);
        }
        const h = G.hero;
        if (h && !h.dead && heroContact(h, m, radius)) {
          const dx = h.x - m.x, dz = h.z - m.z, d = Math.hypot(dx, dz) || 1;
          hitAlly(h, menDmg * G.dmgMul * .6, dx / d, dz / d, m);
        }
        for (const f of ctx.footmen) {
          if (f.dead) continue;
          const d = Math.hypot(f.x - m.x, f.z - m.z);
          if (d < radius) {
            hitAlly(f, menDmg * G.dmgMul * .6, (f.x - m.x) / (d || 1), (f.z - m.z) / (d || 1), m);
          }
        }
      },
    };
  },

  // 受伤越重跑得越快（如食尸鬼）
  frenzy(maxBonus = .55) {
    return {
      onTick(m) {
        m.spdK *= 1 + maxBonus * (1 - m.hp / m.maxHp);
      },
    };
  },

  // 血量低于阈值时进入狂暴（如熔岩巨像）
  enrage(hpRatio = .3, spdMult = 1.25) {
    return {
      onTick(m, dt, ctx) {
        if (m.hp < m.maxHp * hpRatio) {
          m.spdK *= spdMult;
          if (!m.rage) {
            m.rage = true;
            ctx.sfx('roar', m.x, m.z, 1, .9);
            fxEmbers(m.x, m.y + 2, m.z, 40, 1.2);
            ctx.shake(.6);
          }
        }
      },
    };
  },

  // 间歇跳跃推进步态（如史莱姆、巨蟾）
  hop(freq = 1.0, burstMult = 2.4) {
    return {
      onTick(m, dt) {
        if (!m.foe) m.hop = (m.hop + dt * freq * (1 - m.slowF * .6)) % 1;
        m.hopMul = (m.hop > .22 && m.hop < .62) ? burstMult : .1;
      },
    };
  },

  // 战鼓加速光环（如战鼓手）
  auraHaste(radius = 3.4, bonus = .3) {
    return {
      onTick(m, dt, ctx) {
        const b0 = m.beat; m.beat += dt * 7.5;
        if (!m.vis || m.dying) return;
        if (Math.floor(m.beat / TAU) !== Math.floor(b0 / TAU)) {
          fxTimed(4, m.x, m.y + .08, m.z, radius * 1.5, radius * 1.5, 1.4, .5, .2, .22, .5, { ground: true });
        }
        const r2 = radius * radius;
        ctx.aoeMonsters(m.x, m.z, radius, o => {
          if (o !== m && !o.dead && !o.fly && !o.def.boss && dist2(m.x, m.z, o.x, o.z) < r2) {
            o.haste = Math.max(o.haste, bonus);
          }
        });
      },
    };
  },

  // 行进途中定时召唤随从（如死灵法师、蜘蛛女皇、埋骨古王）
  summon(childType, count = 2, everySec = 7.5, maxCasts = 3, hpRatio = .6, glowCol = [.4, 1.6, .6]) {
    return {
      onSpawn(m) {
        m._sumN = 0;
        m._sumT = everySec * rr(.45, .7);
      },
      onTick(m, dt, ctx) {
        if (!m.vis || !MON[childType]) return;
        m._sumT -= dt;
        if (m._sumT <= 0 && m._sumN < maxCasts && ctx.monsters.length < 170) {
          m._sumT = everySec; m._sumN++; m.cast = 1;
          ctx.sfx('ignite', m.x, m.z, .7, .3);
          for (let i = 0; i < count; i++) {
            const q = ctx.spawn(childType, {
              route: m.rid, level: m.level, rewardXp: false,
              s: Math.max(.5, m.s - .6 - .3 * i - (m.def.boss ? 1.2 : 0)),
              lat: clamp(m.lat + (i - (count - 1) / 2) * .8 + rr(-.1, .1), -.9, .9),
              hpMul: m.hpMul * hpRatio,
              pop: 1,
            });
            if (q) {
              fxTimed(4, q.x, q.y + .08, q.z, 1.8, 1.8, .4, 1.6, .7, .6, .5, { ground: true });
              fxDust(q.x, q.y + .1, q.z, 4, .6, { a: .4, c: [.2, .34, .24] });
            }
          }
        }
      },
      onDraw(m) {
        if (m.cast > 0) {
          const sc = m.scale;
          FX.add.push(m.x, m.y + m.hitH * 1.6, m.z, 3.2 * m.cast * sc, 3.2 * m.cast * sc, 0, 0, glowCol[0], glowCol[1], glowCol[2], .28 * m.cast, 2, 0, 0, 0);
        }
      },
    };
  },
};
