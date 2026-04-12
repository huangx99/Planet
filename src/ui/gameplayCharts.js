function polylinePoints(points, width, height, padding) {
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maxIndex = Math.max(points.length - 1, 1);

  return points
    .map((point, index) => {
      const x = padding.left + (innerWidth * index) / maxIndex;
      const y = padding.top + innerHeight - (point.value / 10) * innerHeight;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function buildAxisLabels(points, width, height, padding) {
  const innerWidth = width - padding.left - padding.right;
  const maxIndex = Math.max(points.length - 1, 1);

  return points
    .map((point, index) => {
      const x = padding.left + (innerWidth * index) / maxIndex;
      return `<text x="${x.toFixed(2)}" y="${height - 8}" text-anchor="middle">${point.turn}</text>`;
    })
    .join("");
}

function circleSegment(radius, strokeWidth, startOffset, portion, color) {
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * portion;
  const gap = circumference - dash;
  const offset = circumference * (1 - startOffset);

  return `<circle cx="70" cy="70" r="${radius}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-dasharray="${dash.toFixed(
    2,
  )} ${gap.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 70 70)" />`;
}

export function renderTrendChartSvg(trendSeries) {
  const width = 360;
  const height = 176;
  const padding = { top: 18, right: 12, bottom: 28, left: 26 };
  const referencePoints = trendSeries[0]?.points ?? [];
  const gridLines = [0, 2.5, 5, 7.5, 10]
    .map((value) => {
      const y = padding.top + (height - padding.top - padding.bottom) - (value / 10) * (height - padding.top - padding.bottom);
      return `<line x1="${padding.left}" y1="${y.toFixed(2)}" x2="${width - padding.right}" y2="${y.toFixed(
        2,
      )}" /><text x="6" y="${(y + 4).toFixed(2)}">${value}</text>`;
    })
    .join("");

  const lines = trendSeries
    .map(
      (series) => `
        <polyline points="${polylinePoints(series.points, width, height, padding)}" fill="none" stroke="${series.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
      `,
    )
    .join("");

  return `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <g class="chart-gridlines">${gridLines}</g>
      <g class="chart-axis-labels">${buildAxisLabels(referencePoints, width, height, padding)}</g>
      <g class="chart-series">${lines}</g>
    </svg>
  `;
}

export function renderDonutChartSvg(segments, centerLabel, centerValue) {
  const radius = 42;
  const strokeWidth = 16;
  let startOffset = 0;
  const arcs = segments
    .map((segment) => {
      const portion = Math.max(0, segment.share / 100);
      const markup = circleSegment(radius, strokeWidth, startOffset, portion, segment.color);
      startOffset += portion;
      return markup;
    })
    .join("");

  return `
    <svg class="chart-svg chart-svg-donut" viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="70" r="${radius}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="${strokeWidth}" />
      ${arcs}
      <text x="70" y="64" text-anchor="middle" class="chart-center-label">${centerLabel}</text>
      <text x="70" y="84" text-anchor="middle" class="chart-center-value">${centerValue}</text>
    </svg>
  `;
}
