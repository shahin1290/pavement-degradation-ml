import { Box, Typography } from '@mui/material';

import { useResults, Loading, fmt } from './common';
import { LAYER_NAME } from '../../services/layers';

// Simple bowl measurements (SCI200, BDI, BCI, D1500): which layer each part of the bowl shows, measured with the
// Spearman rank correlation against the backcalculated moduli (data: bowl_indices.json, built by condition_indices.py).

const LAYERS = ['E1', 'E2', 'E3', 'E4'];
const ZONES = [ // where each measurement is taken on the bowl (mm from the wheel)
  { id: 'SCI200', from: 0, to: 200, color: '#2a78d6' },
  { id: 'BDI', from: 300, to: 600, color: '#7a5cc7' },
  { id: 'BCI', from: 900, to: 1200, color: '#d9822b' },
  { id: 'D1500', from: 1460, to: 1500, color: '#8a6e52' },
];

const strength = (r) => {
  const a = Math.abs(r);
  if (a >= 0.8) return { word: 'strong', alpha: 0.9 };
  if (a >= 0.5) return { word: 'moderate', alpha: 0.6 };
  if (a >= 0.3) return { word: 'weak', alpha: 0.32 };
  return { word: 'none', alpha: 0 };
};

/** A sketch of the deflection bowl with the four places where the measurements are taken. */
function BowlSketch() {
  const W = 640; const H = 170; const x0 = 40; const x1 = W - 20;
  const X = (mm) => x0 + (mm / 1500) * (x1 - x0);
  const Y = (mm) => 30 + 105 * Math.exp(-((mm / 520) ** 1.6)); // a typical bowl shape, for the picture only
  const path = Array.from({ length: 61 }, (_, i) => i * 25).map((mm, i) => `${i ? 'L' : 'M'}${X(mm)},${Y(mm)}`).join(' ');
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, display: 'block' }} role="img"
        aria-label="Deflection bowl with the places where SCI200, BDI, BCI and D1500 are measured">
        <line x1={x0} y1={30} x2={x1} y2={30} stroke="#9aa5b1" strokeWidth="1" />
        <text x={x0} y={18} fontSize="11" fill="#555">▼ wheel</text>
        <text x={x1} y={18} fontSize="11" fill="#555" textAnchor="end">road surface</text>
        {ZONES.map((z) => (
          <g key={z.id}>
            <rect x={X(z.from)} y={30} width={Math.max(4, X(z.to) - X(z.from))} height={110} fill={z.color} opacity="0.13" />
            <text x={(X(z.from) + X(z.to)) / 2} y={156} fontSize="12" fontWeight="700" fill={z.color} textAnchor="middle">{z.id}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#1b2430" strokeWidth="2.5" />
        <text x={X(230)} y={Y(230) + 16} fontSize="11" fill="#1b2430">deepest under the wheel</text>
      </svg>
    </Box>
  );
}

/** Grid: each row = one measurement, each column = one layer; darker = stronger link. */
function LinkGrid({ rows }) {
  return (
    <Box sx={{ overflowX: 'auto', border: 1, borderColor: 'divider', borderRadius: 2 }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 14,
        '& td, & th': { p: 1, borderBottom: 1, borderColor: 'divider', textAlign: 'center' } }}
      >
        <thead>
          <tr>
            <Box component="th" sx={{ textAlign: 'left !important' }}>Measurement (part of the bowl)</Box>
            {LAYERS.map((l) => <th key={l}>{LAYER_NAME[l]}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const best = LAYERS.reduce((a, b) => (Math.abs(r.corr[b]) > Math.abs(r.corr[a]) ? b : a));
            return (
              <tr key={r.id}>
                <Box component="td" sx={{ textAlign: 'left !important' }}>
                  <b>{r.name}</b> <span style={{ opacity: 0.7 }}>· {r.where}</span>
                </Box>
                {LAYERS.map((l) => {
                  const s = strength(r.corr[l]);
                  return (
                    <Box component="td" key={l}
                      sx={{ bgcolor: `rgba(21, 101, 192, ${s.alpha})`, color: s.alpha > 0.5 ? '#fff' : 'inherit',
                        fontWeight: l === best ? 800 : 400, outline: l === best ? '2px solid #0d3c75' : 'none', outlineOffset: '-2px' }}
                    >
                      <Box sx={{ fontSize: 15 }}>{fmt(r.corr[l], 2)}</Box>
                      <Box sx={{ fontSize: 11.5, opacity: 0.85 }}>{s.word}</Box>
                    </Box>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </Box>
    </Box>
  );
}

const SCALE = [
  { range: '−0.8 to −1', word: 'strong', alpha: 0.9, text: 'the number almost fully follows this layer' },
  { range: '−0.5 to −0.8', word: 'moderate', alpha: 0.6, text: 'clearly linked, but other things matter too' },
  { range: '−0.3 to −0.5', word: 'weak', alpha: 0.32, text: 'a small link' },
  { range: '−0.3 to +0.3', word: 'none', alpha: 0, text: 'no real link' },
];

function BowlIndicesSection() {
  const { data, error } = useResults('bowl_indices');
  if (!data) return <Loading error={error} />;
  return (
    <>
      <Typography sx={{ mb: 1 }}>
        A softer layer makes the road bend more. We compare <b>how much the road bends</b> at different places in the bowl
        with <b>how stiff each layer is</b>, to see which part of the bowl tells us about which layer.
      </Typography>
      <BowlSketch />
      <Typography variant="body2" sx={{ mt: 1, mb: 1 }}>
        We do this over about {fmt(Math.round(data.n_clean / 1000) * 1000)} road points and ask: <b>when the deflection is
        bigger, is that layer softer?</b> The number in each cell is the correlation (−1 to +1). The numbers are negative
        because more deflection goes with lower stiffness: a softer road bends more. <b>Closer to −1 = that part of the bowl
        tells us more about that layer.</b>
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 1, fontSize: 13 }}>
        {SCALE.map((c) => (
          <Box key={c.word} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Box sx={{ width: 14, height: 14, borderRadius: 0.5, border: 1, borderColor: 'divider', bgcolor: `rgba(21, 101, 192, ${c.alpha})` }} />
            <span><b>{c.word}</b> {c.range}</span>
          </Box>
        ))}
      </Box>
      <LinkGrid rows={data.rows} />
      <Box sx={{ mt: 2, p: 1.5, borderRadius: 1.5, bgcolor: '#eef5fb', borderLeft: 4, borderColor: 'primary.main' }}>
        <Typography variant="body2">
          <b>Conclusion:</b> SCI200 and BDI reflect asphalt and base stiffness only weakly on their own; adding layer
          thickness improves the asphalt estimate considerably, but the base remains poorly determined. BCI and D1500 reflect
          subbase and subgrade stiffness well without thickness. For accurate moduli of all layers, the full bowl with
          thicknesses is needed, as in the backcalculation and the ML model.
        </Typography>
      </Box>
    </>
  );
}

export default BowlIndicesSection;
