// STRIKE 3D — central tuning constants.
export const CFG = {
  capsule: { radius: 0.35, halfHeight: 0.5 }, // total height = 2*(0.5+0.35) = 1.7 m
  eyeHeight: 1.58,
  crouchEyeHeight: 1.02,
  speeds: {
    run: 4.6,      // default move (Run clip)
    sprint: 6.3,   // Shift (Sprint clip)
    ads: 2.4,      // aiming down sights (Walk/Jog clip)
    crouch: 1.7,   // C / Ctrl (Crouch Walk clip)
  },
  accel: 16,
  airControl: 0.3,
  gravity: -22,
  jumpSpeed: 6.6,
  animFade: 0.14,
  fov: 75,
  adsFov: 50,
  sens: 0.0022,      // radians per mouse px
  touchSens: 0.0045, // radians per touch px
  weapon: {
    magSize: 30,
    reserve: 90,
    rpm: 620,
    damage: 26,
    headMult: 2.6,
    reloadTime: 2.6,
    spreadBaseDeg: 0.35,
    spreadMoveDeg: 0.9,
    spreadPerShotDeg: 0.55,
    spreadMaxDeg: 5.0,
    spreadRecoverDeg: 4.0,
    recoilPitchDeg: 0.85,
    recoilYawDeg: 0.32,
    adsSpreadMul: 0.35,
    adsRecoilMul: 0.72,
    range: 150,
  },
};
