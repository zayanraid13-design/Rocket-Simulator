// Equations sheet data: 14 sections with static trusted formula HTML and 30 symbols with SI units.
export const EQUATION_VARIABLES = Object.freeze({
  dv: { symbol: 'Δv', meaningKey: 'equations.var.dv.meaning', unit: 'm/s' },
  ve: { symbol: 've', meaningKey: 'equations.var.ve.meaning', unit: 'm/s' },
  isp: { symbol: 'Isp', meaningKey: 'equations.var.isp.meaning', unit: 's' },
  g0: { symbol: 'g0', meaningKey: 'equations.var.g0.meaning', unit: 'm/s^2' },
  m0: { symbol: 'm0', meaningKey: 'equations.var.m0.meaning', unit: 'kg' },
  mf: { symbol: 'mf', meaningKey: 'equations.var.mf.meaning', unit: 'kg' },
  mdot: { symbol: 'ṁ', meaningKey: 'equations.var.mdot.meaning', unit: 'kg/s' },
  thrust: { symbol: 'F', meaningKey: 'equations.var.thrust.meaning', unit: 'N' },
  pe: { symbol: 'Pe', meaningKey: 'equations.var.pe.meaning', unit: 'Pa' },
  pa: { symbol: 'Pa', meaningKey: 'equations.var.pa.meaning', unit: 'Pa' },
  ae: { symbol: 'Ae', meaningKey: 'equations.var.ae.meaning', unit: 'm^2' },
  sm: { symbol: 'SM', meaningKey: 'equations.var.sm.meaning', unit: 'calibers' },
  xcop: { symbol: 'xCoP', meaningKey: 'equations.var.xcop.meaning', unit: 'm' },
  xcom: { symbol: 'xCoM', meaningKey: 'equations.var.xcom.meaning', unit: 'm' },
  d: { symbol: 'd', meaningKey: 'equations.var.d.meaning', unit: 'm' },
  q: { symbol: 'q', meaningKey: 'equations.var.q.meaning', unit: 'Pa' },
  rho: { symbol: 'ρ', meaningKey: 'equations.var.rho.meaning', unit: 'kg/m^3' },
  mach: { symbol: 'M', meaningKey: 'equations.var.mach.meaning', unit: '1' },
  mu: { symbol: 'μ', meaningKey: 'equations.var.mu.meaning', unit: 'm^3/s^2' },
  r: { symbol: 'r', meaningKey: 'equations.var.r.meaning', unit: 'm' },
  aorbit: { symbol: 'a', meaningKey: 'equations.var.aorbit.meaning', unit: 'm' },
  T: { symbol: 'T', meaningKey: 'equations.var.T.meaning', unit: 's' },
  v: { symbol: 'v', meaningKey: 'equations.var.v.meaning', unit: 'm/s' },
  a: { symbol: 'a', meaningKey: 'equations.var.a.meaning', unit: 'm/s' },
  theta: { symbol: 'θ', meaningKey: 'equations.var.theta.meaning', unit: 'deg' },
  lambda: { symbol: 'λ', meaningKey: 'equations.var.lambda.meaning', unit: '1' },
  eps: { symbol: 'ε', meaningKey: 'equations.var.eps.meaning', unit: 'J/kg' },
  qdot: { symbol: 'qdot', meaningKey: 'equations.var.qdot.meaning', unit: 'W/m^2' },
  vh: { symbol: 'vh', meaningKey: 'equations.var.vh.meaning', unit: 'm/s' },
  vv: { symbol: 'vv', meaningKey: 'equations.var.vv.meaning', unit: 'm/s' },
});

export const EQUATIONS = Object.freeze([
  {
    id: 'tsiolkovsky', titleKey: 'equations.tsiolkovsky.title', noteKey: 'equations.tsiolkovsky.note',
    formula: 'Δv = I<sub>sp</sub> g<sub>0</sub> ln(m<sub>0</sub> / m<sub>f</sub>)',
    copy: 'dv = Isp * g0 * ln(m0 / mf)', vars: ['dv', 'isp', 'g0', 'm0', 'mf'],
  },
  {
    id: 'thrust', titleKey: 'equations.thrust.title', noteKey: 'equations.thrust.note',
    formula: 'F = λ F<sub>vac</sub> − P<sub>a</sub> A<sub>e</sub>',
    copy: 'F = lambda * F_vac - Pa * Ae', vars: ['thrust', 'lambda', 'pa', 'ae'],
  },
  {
    id: 'massFlow', titleKey: 'equations.massFlow.title', noteKey: 'equations.massFlow.note',
    formula: 'ṁ = λ F<sub>vac</sub> / (I<sub>sp</sub> g<sub>0</sub>)',
    copy: 'mdot = lambda * F_vac / (Isp * g0)', vars: ['mdot', 'lambda', 'thrust', 'isp', 'g0'],
  },
  {
    id: 'isp', titleKey: 'equations.isp.title', noteKey: 'equations.isp.note',
    formula: 'v<sub>e</sub> = I<sub>sp</sub> g<sub>0</sub>',
    copy: 've = Isp * g0', vars: ['ve', 'isp', 'g0'],
  },
  {
    id: 'staging', titleKey: 'equations.staging.title', noteKey: 'equations.staging.note',
    formula: 'Δv = Σ I<sub>sp,i</sub> g<sub>0</sub> ln(m<sub>0,i</sub> / m<sub>f,i</sub>)',
    copy: 'dv = sum(Isp_i * g0 * ln(m0_i / mf_i))', vars: ['dv', 'isp', 'g0', 'm0', 'mf'],
  },
  {
    id: 'staticMargin', titleKey: 'equations.staticMargin.title', noteKey: 'equations.staticMargin.note',
    formula: 'SM = (x<sub>CoP</sub> − x<sub>CoM</sub>) / d',
    copy: 'SM = (xCoP - xCoM) / d', vars: ['sm', 'xcop', 'xcom', 'd'],
  },
  {
    id: 'dynamicPressure', titleKey: 'equations.dynamicPressure.title', noteKey: 'equations.dynamicPressure.note',
    formula: 'q = ½ ρ v²',
    copy: 'q = 0.5 * rho * v^2', vars: ['q', 'rho', 'v'],
  },
  {
    id: 'mach', titleKey: 'equations.mach.title', noteKey: 'equations.mach.note',
    formula: 'M = v / a',
    copy: 'M = v / a', vars: ['mach', 'v', 'a'],
  },
  {
    id: 'gravityTurn', titleKey: 'equations.gravityTurn.title', noteKey: 'equations.gravityTurn.note',
    formula: 'v<sub>h</sub> = v sin θ, v<sub>v</sub> = v cos θ',
    copy: 'vh = v * sin(theta), vv = v * cos(theta)', vars: ['vh', 'vv', 'v', 'theta'],
  },
  {
    id: 'visViva', titleKey: 'equations.visViva.title', noteKey: 'equations.visViva.note',
    formula: 'v² = μ (2 / r − 1 / a)',
    copy: 'v^2 = mu * (2 / r - 1 / a)', vars: ['v', 'mu', 'r', 'aorbit'],
  },
  {
    id: 'hohmann', titleKey: 'equations.hohmann.title', noteKey: 'equations.hohmann.note',
    formula: 'Δv<sub>1</sub> = √(μ / r<sub>1</sub>) (√(2 r<sub>2</sub> / (r<sub>1</sub> + r<sub>2</sub>)) − 1)<br>'
      + 'Δv<sub>2</sub> = √(μ / r<sub>2</sub>) (1 − √(2 r<sub>1</sub> / (r<sub>1</sub> + r<sub>2</sub>)))',
    copy: 'dv1 = sqrt(mu / r1) * (sqrt(2 * r2 / (r1 + r2)) - 1); dv2 = sqrt(mu / r2) * (1 - sqrt(2 * r1 / (r1 + r2)))',
    vars: ['dv', 'mu', 'r', 'aorbit'],
  },
  {
    id: 'kepler3', titleKey: 'equations.kepler3.title', noteKey: 'equations.kepler3.note',
    formula: 'T = 2π √(a³ / μ)',
    copy: 'T = 2 * pi * sqrt(a^3 / mu)', vars: ['T', 'aorbit', 'mu'],
  },
  {
    id: 'orbitEnergy', titleKey: 'equations.orbitEnergy.title', noteKey: 'equations.orbitEnergy.note',
    formula: 'ε = v² / 2 − μ / r = −μ / (2 a)',
    copy: 'eps = v^2 / 2 - mu / r = -mu / (2 * a)', vars: ['eps', 'v', 'mu', 'r', 'aorbit'],
  },
  {
    id: 'heatFlux', titleKey: 'equations.heatFlux.title', noteKey: 'equations.heatFlux.note',
    formula: 'qdot = k √ρ v³',
    copy: 'qdot = k * sqrt(rho) * v^3', vars: ['qdot', 'rho', 'v'],
  },
]);
