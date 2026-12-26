export const formatNumber = (n, decimals = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const tokensSince = (ms, perMinute) => Math.floor((ms / 60000) * perMinute);

// "2026-02" -> months since year 0, so uneven dates space correctly
export const monthIndex = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + m - 1;
};

export const linearScale = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);

export const logScale = (d0, d1, r0, r1) => {
  const f = linearScale(Math.log10(d0), Math.log10(d1), r0, r1);
  return (v) => f(Math.log10(v));
};
