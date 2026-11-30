export const CHART_PALETTE = {
  light: {
    income: '#059669',
    expense: '#e11d48',
    text: '#6b655f',
    legend: '#44403c',
    grid: '#e7e5e4',
    tooltip: '#1c1917',
  },
  dark: {
    income: '#34d399',
    expense: '#fb7185',
    text: '#a8a29e',
    legend: '#d6d3d1',
    grid: '#44403c',
    tooltip: '#292524',
  },
} as const;

export type ChartPalette = (typeof CHART_PALETTE)['light' | 'dark'];
