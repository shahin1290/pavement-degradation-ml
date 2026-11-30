import { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, ButtonBase, Chip, CircularProgress, MenuItem, Paper, Slider, TextField, ToggleButton,
  ToggleButtonGroup, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import Section from '../components/Section';
import { REGIONS } from '../services/region';
import { LAYER_LABEL } from '../services/layers';
import { twinWhatIf } from '../services/api';

// Digital twin of the road network: every 20 m point with its layers, stiffness, strain and condition per survey
// (data: frontend/public/twin/<region>/, built by make_twin_data.py), plus what-if scenarios from the backend
// (/api/twin/whatif, the same layered elastic model as the backcalculation).

const GRADE_COLORS = {
  Good: '#2e8b57', Adequate: '#9acd32', Satisfactory: '#f2c94c', Alarming: '#f2994a', Deteriorating: '#d64545',
};
const NO_DATA = '#d9dee4';
const HATCH = 'repeating-linear-gradient(45deg, #c9d1da 0 3px, #ffffff 3px 6px)';
const SENSORS = [0, 130, 215, 300, 450, 600, 900, 1200, 1500];
const LAYERS = [
  { name: 'Asphalt', color: '#2f343b', text: '#ffffff' },
  { name: 'Base', color: '#8c8f94', text: '#ffffff' },
  { name: 'Subbase', color: '#c9b58f', text: '#2b2418' },
  { name: 'Subgrade', color: '#8a6e52', text: '#ffffff' },
];
const fmt = (v, d = 0) => (v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));

const cache = {};
function loadJson(path) {
  if (!cache[path]) {
    cache[path] = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${path} (HTTP ${r.status}). Run make_twin_data.py.`);
      return r.json();
    });
    cache[path].catch(() => delete cache[path]);
  }
  return cache[path];
}

function useJson(path) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    setState({ data: null, error: null });
    loadJson(path).then((data) => alive && setState({ data, error: null })).catch((error) => alive && setState({ data: null, error }));
    return () => { alive = false; };
  }, [path]);
  return state;
}

function GradeChip({ grade }) {
  if (!grade) return <Chip size="small" label="no grade" variant="outlined" />;
  return <Chip size="small" label={grade} sx={{ fontWeight: 700, bgcolor: alpha(GRADE_COLORS[grade], 0.45) }} />;
}

function Card({ title, right, children, dark }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%', ...(dark ? { bgcolor: '#14304a', color: '#fff', borderColor: '#14304a' } : {}) }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
        <Typography variant="h6" sx={{ fontSize: '1.05rem' }}>{title}</Typography>
        {right}
      </Box>
      {children}
    </Paper>
  );
}

/** 1. The whole road: one row per survey, one cell per 500 m, coloured by cracking grade. */
function RoadStrip({ road, surveys, cellKm, selected, onSelect }) {
  const start = Math.floor(road.km_from / cellKm) * cellKm;
  const n = Math.max(1, Math.round((Math.floor(road.km_to / cellKm) * cellKm - start) / cellKm) + 1);
  const kms = Array.from({ length: n }, (_, i) => Math.round((start + i * cellKm) * 10) / 10);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => kms[Math.min(n - 1, Math.round(f * (n - 1)))]);
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Box sx={{ minWidth: Math.max(640, n * 7), display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {Object.keys(surveys).map((s) => {
          const byKm = Object.fromEntries((road.cells[s] || []).map((c) => [c.km.toFixed(1), c]));
          return (
            <Box key={s} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" sx={{ width: 76, flexShrink: 0, fontWeight: 600 }}>{surveys[s]}</Typography>
              <Box sx={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: '2px' }}>
                {kms.map((km) => {
                  const c = byKm[km.toFixed(1)];
                  const bg = !c || !c.grade ? NO_DATA : c.uncertain >= 0.5 ? HATCH : GRADE_COLORS[c.grade];
                  const sel = selected === km;
                  return (
                    <ButtonBase
                      key={km}
                      onClick={() => onSelect(km)}
                      title={c ? `km ${km.toFixed(1)}–${(km + cellKm).toFixed(1)}: ${c.grade || 'no usable bowls'}${c.strain ? `, ${c.strain} µε` : ''}${c.uncertain >= 0.5 ? ' (mostly uncertain)' : ''}` : `km ${km.toFixed(1)}: not measured`}
                      aria-label={`km ${km.toFixed(1)}, ${surveys[s]}`}
                      sx={{ height: 24, borderRadius: '3px', background: bg, outline: sel ? '3px solid #14304a' : 'none', outlineOffset: '1px', zIndex: sel ? 1 : 0 }}
                    />
                  );
                })}
              </Box>
            </Box>
          );
        })}
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Box sx={{ width: 76, flexShrink: 0 }} />
          <Box sx={{ flex: 1, display: 'flex', justifyContent: 'space-between' }}>
            {ticks.map((t, i) => <Typography key={i} variant="caption" color="text.secondary">km {fmt(t, 1)}</Typography>)}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function Legend5() {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 1.5, fontSize: 13 }}>
      {Object.entries(GRADE_COLORS).map(([g, c]) => (
        <Box key={g} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
          <Box sx={{ width: 14, height: 14, borderRadius: '3px', bgcolor: c }} />{g}
        </Box>
      ))}
      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}><Box sx={{ width: 14, height: 14, borderRadius: '3px', background: HATCH }} />Mostly uncertain (moduli at a limit)</Box>
      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}><Box sx={{ width: 14, height: 14, borderRadius: '3px', bgcolor: NO_DATA }} />No usable bowl</Box>
    </Box>
  );
}

/** 2. X-ray: the layers to scale with their stiffness, the soil and the asphalt strain. */
function XRay({ point, s, state }) {
  const thk = state?.thk_mm || point.thk;
  const E = state?.E_MPa || s.E;
  const px = (t) => Math.max(30, Math.min(170, t * 0.16));
  const keys = ['E1', 'E2', 'E3', 'E4'];
  const strain = state ? state.asphalt_tension_ue : s.ours;
  const grade = state ? state.grade : s.grade;
  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 0.5 }}>
        <Typography variant="caption" sx={{ fontWeight: 700 }}>▼ Truck wheel {state ? fmt(state.wheel_kN) : 50} kN · 800 kPa</Typography>
      </Box>
      <Box sx={{ borderRadius: 1.5, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
        {LAYERS.map((l, i) => (
          <Box key={l.name} sx={{ height: i < 3 ? px(thk[i]) : 64, bgcolor: l.color, color: l.text, px: 1.5,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, gap: 1 }}
          >
            <span><b>{l.name}</b>{i < 3 ? ` ${fmt(thk[i])} mm` : point.soil ? ` · ${point.soil}` : ''}</span>
            <span>{LAYER_LABEL[keys[i]]} <b>{fmt(E[i])}</b> MPa</span>
          </Box>
        ))}
      </Box>
      {strain != null && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, fontSize: 13 }}>
          <Box sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: GRADE_COLORS[grade] || NO_DATA, flexShrink: 0 }} />
          <span>Asphalt strain <b>{fmt(strain)} µε</b> · {grade}</span>
        </Box>
      )}
    </Box>
  );
}

/** The 20 m points inside the selected 500 m box: click one to see it in the x-ray. */
function PointPicker({ points, sv, idx, onPick, boxFrom, boxTo, cell }) {
  return (
    <Box sx={{ mb: 2, p: 1.25, borderRadius: 1.5, bgcolor: '#f5f7fa', border: 1, borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 0.75 }}>
        <Typography variant="body2">
          Box <b>km {fmt(boxFrom, 1)}–{fmt(boxTo, 1)}</b>: {points.length} points of 20 m
          {cell?.strain != null && <> · typical strain {fmt(cell.strain)} µε ({cell.grade})</>}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Button size="small" disabled={idx <= 0} onClick={() => onPick(idx - 1)}>◀ 20 m</Button>
          <Typography variant="caption" color="text.secondary">point {idx + 1} of {points.length}</Typography>
          <Button size="small" disabled={idx >= points.length - 1} onClick={() => onPick(idx + 1)}>20 m ▶</Button>
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(points.length, 1)}, minmax(0, 1fr))`, gap: '2px' }}>
        {points.map((p, i) => {
          const q = p.s?.[sv];
          const bg = !q || !q.grade ? NO_DATA : q.lim ? HATCH : GRADE_COLORS[q.grade];
          return (
            <ButtonBase key={p.key} onClick={() => onPick(i)} aria-label={`km ${fmt(p.km, 2)}`}
              title={`km ${fmt(p.km, 2)}: ${q?.ours != null ? `${fmt(q.ours)} µε, ${q.grade}` : 'no usable bowl'}${q?.lim ? ' (modulus at a limit)' : ''}`}
              sx={{ height: 18, borderRadius: '2px', background: bg, outline: i === idx ? '3px solid #14304a' : 'none', outlineOffset: '1px', zIndex: i === idx ? 1 : 0 }} />
          );
        })}
      </Box>
      <Typography variant="caption" color="text.secondary">Each small box is one 20 m point in this 500 m box. The x-ray below shows the outlined one.</Typography>
    </Box>
  );
}

function BowlChart({ measured, now, scenario }) {
  const theme = useTheme();
  const data = SENSORS.map((r, i) => ({ r, measured: measured?.[i], now: now?.[i], scenario: scenario?.[i] }));
  return (
    <Box sx={{ height: 230 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={theme.palette.divider} />
          <XAxis dataKey="r" type="number" domain={[0, 1500]} ticks={[0, 300, 600, 900, 1200, 1500]} tick={{ fontSize: 12 }}
            label={{ value: 'Distance from wheel (mm)', position: 'insideBottom', offset: -10, fontSize: 12 }} />
          <YAxis reversed width={44} tick={{ fontSize: 12 }} />
          <Tooltip formatter={(v) => (v == null ? '–' : `${fmt(v, 1)} µm`)} labelFormatter={(r) => `${r} mm`} />
          <Legend verticalAlign="top" height={26} wrapperStyle={{ fontSize: 12 }} />
          <Line dataKey="measured" name="Measured (TSD)" stroke="#1b2430" strokeWidth={0} dot={{ r: 3.5, fill: '#1b2430' }} isAnimationActive={false} />
          {now && <Line dataKey="now" name="Calculated now" stroke="#2a78d6" strokeWidth={2} dot={false} isAnimationActive={false} />}
          {scenario && <Line dataKey="scenario" name="Scenario" stroke="#e07b39" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
}

function DigitalTwinPage() {
  const [regionId, setRegionId] = useState(REGIONS[0].id);
  const region = REGIONS.find((r) => r.id === regionId);
  const index = useJson(`/twin/${regionId}/index.json`);
  const [roadId, setRoadId] = useState(null);
  const roadKey = index.data && (roadId && index.data.roads.some((r) => r.id === roadId) ? roadId : index.data.roads[0]?.id);
  const road = useJson(roadKey ? `/twin/${regionId}/roads/${roadKey}.json` : null);
  const surveys = index.data?.surveys || {};
  const lastSurvey = Object.keys(surveys).slice(-1)[0] || '4';
  const [survey, setSurvey] = useState(null);
  const sv = survey && surveys[survey] ? survey : lastSurvey;
  const [cellKm, setCellKm] = useState(null);
  const [pointIdx, setPointIdx] = useState(0);

  // "try a repair": extra asphalt on top, and the result
  const [overlay, setOverlay] = useState(40);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const step = index.data?.cell_km || 0.5;
  const cellSel = cellKm ?? (road.data ? Math.floor(road.data.points[Math.floor(road.data.points.length / 2)].km / step) * step : null);
  const cellPoints = useMemo(() => (road.data && cellSel != null
    ? road.data.points.filter((p) => Math.floor(p.km / step + 1e-9) * step >= cellSel - 1e-6 && Math.floor(p.km / step + 1e-9) * step < cellSel + 1e-6)
    : []), [road.data, cellSel, step]);
  const point = cellPoints[Math.min(pointIdx, Math.max(0, cellPoints.length - 1))];
  const s = point?.s?.[sv];

  // reset scenario when the point or survey changes
  useEffect(() => { setResult(null); setErr(null); }, [point?.key, sv]);

  const run = async () => {
    if (!point || !s) return;
    setBusy(true); setErr(null);
    try {
      setResult(await twinWhatIf({ thk_mm: point.thk, E_MPa: s.E, overlay_mm: overlay }));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const pickRegion = (id) => { setRegionId(id); setRoadId(null); setCellKm(null); setPointIdx(0); setSurvey(null); };
  const pickRoad = (id) => { setRoadId(id); setCellKm(null); setPointIdx(0); };

  return (
    <Section
      title="🛰️ Digital Twin"
      intro="A digital copy of the measured roads: every 20 m point with its layers, stiffness, strain and condition in each survey, and a tool to test what happens if the road or the load changes."
    >
      {/* controls */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive value={regionId} onChange={(_, v) => v && pickRegion(v)}>
          {REGIONS.map((r) => <ToggleButton key={r.id} value={r.id} sx={{ textTransform: 'none', fontWeight: 700 }}>{r.name}</ToggleButton>)}
        </ToggleButtonGroup>
        {index.data && (
          <TextField select size="small" label="Road" value={roadKey || ''} onChange={(e) => pickRoad(e.target.value)} sx={{ minWidth: 260 }}>
            {index.data.roads.map((r) => (
              <MenuItem key={r.id} value={r.id}>
                Road {r.road} ({r.section}) · km {fmt(r.km_from, 1)}–{fmt(r.km_to, 1)} · {fmt(r.alarming_pct, 0)}% alarming+
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField select size="small" label="Survey for the x-ray" value={sv} onChange={(e) => setSurvey(e.target.value)} sx={{ minWidth: 170 }}>
          {Object.entries(surveys).map(([k, d]) => <MenuItem key={k} value={k}>{d}</MenuItem>)}
        </TextField>
      </Box>

      {(index.error || road.error) && <Alert severity="error" sx={{ mb: 2 }}>{(index.error || road.error).message}</Alert>}
      {(!index.data || !road.data) && !(index.error || road.error) && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
      )}

      {road.data && (
        <>
          <Card
            title={`1 · Road ${road.data.road}, every survey`}
            right={<Typography variant="body2" color="text.secondary">Each box = {fmt(step * 1000)} m of road (about 25 points of 20 m) · colour = typical grade of its points · <b>click a box</b></Typography>}
          >
            <RoadStrip road={road.data} surveys={surveys} cellKm={step} selected={cellSel}
              onSelect={(km) => { setCellKm(km); setPointIdx(0); }} />
            <Legend5 />
          </Card>

          {point && (
            <Box sx={{ display: 'grid', gap: 2, mt: 2, gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' } }}>
              <Card
                title={`2 · X-ray of one 20 m point · km ${fmt(point.km, 2)} · ${surveys[sv]}`}
              >
                <PointPicker points={cellPoints} sv={sv} idx={Math.min(pointIdx, cellPoints.length - 1)} onPick={setPointIdx}
                  boxFrom={cellSel} boxTo={cellSel + step} cell={(road.data.cells[sv] || []).find((c) => Math.abs(c.km - cellSel) < 1e-6)} />
                {!s ? (
                  <Alert severity="info">This point was not measured in {surveys[sv]}.</Alert>
                ) : (
                  <>
                    {!s.ok && <Alert severity="warning" sx={{ mb: 1.5 }}>Poor fit ({fmt(s.rms, 1)}%): the moduli of this bowl are not reliable.</Alert>}
                    {s.ok && s.lim && <Alert severity="info" sx={{ mb: 1.5 }}>A modulus is at a limit ({s.lim.replace(/E([2-4])/g, 'Mr$1').replaceAll(';', ', ')}): treat the strain as uncertain.</Alert>}
                    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
                      <XRay point={point} s={s} state={result?.scenario} />
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>Deflection bowl (µm)</Typography>
                        <BowlChart measured={s.D} now={result?.now?.bowl_um} scenario={result?.scenario?.bowl_um} />
                        <Typography variant="caption" color="text.secondary">
                          Fit of the backcalculation {fmt(s.rms, 1)}% · asphalt {fmt(s.T, 1)} °C (corrected to 20 °C) ·
                          heavy traffic {fmt(point.heavy)}/day · Trafikverket strain {fmt(s.eq3)} µε
                        </Typography>
                      </Box>
                    </Box>
                  </>
                )}
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 2 }}>This point over time</Typography>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
                  Click a survey to show it in the x-ray above.
                </Typography>
                <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
                  {Object.entries(surveys).map(([k, d]) => {
                    const h = point.s[k];
                    const on = k === sv;
                    return (
                      <ButtonBase key={k} onClick={() => setSurvey(k)} aria-pressed={on} sx={{ display: 'block', textAlign: 'left', p: 1.25, borderRadius: 1.5,
                        border: on ? 2 : 1, borderColor: on ? 'primary.main' : 'divider', bgcolor: on ? alpha('#1565c0', 0.08) : 'background.paper',
                        boxShadow: on ? 3 : 0, borderLeft: 6, borderLeftColor: (h?.grade && GRADE_COLORS[h.grade]) || NO_DATA,
                        opacity: on ? 1 : 0.85, transition: 'all .15s', '&:hover': { opacity: 1, boxShadow: 2, borderColor: on ? 'primary.main' : 'text.secondary' } }}
                      >
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 0.5 }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>{d}</Typography>
                          {on
                            ? <Chip size="small" color="primary" label="Showing" sx={{ height: 18, fontSize: 10.5, fontWeight: 700 }} />
                            : <Typography variant="caption" color="primary" sx={{ fontWeight: 600 }}>View ›</Typography>}
                        </Box>
                        <Typography variant="caption" color="text.secondary" component="div">rain {fmt(h?.rain)} mm (14 days)</Typography>
                        <Typography variant="body2">{h?.ours != null ? `${fmt(h.ours)} µε` : 'no grade'}</Typography>
                        {h ? (
                          <Box sx={{ display: 'grid', gridTemplateColumns: 'auto auto', columnGap: 1, mt: 0.5, fontSize: 12 }}>
                            {['E1', 'E2', 'E3', 'E4'].map((key, i) => {
                              const atLimit = (h.lim || '').includes(`${key}_`);
                              return (
                                <span key={key} title={atLimit ? 'At a backcalculation limit' : undefined}
                                  style={{ color: atLimit ? '#b26a00' : undefined, fontWeight: atLimit ? 700 : undefined }}>
                                  {LAYER_LABEL[key]} {fmt(h.E[i])}{atLimit ? '*' : ''}
                                </span>
                              );
                            })}
                          </Box>
                        ) : (
                          <Typography variant="caption" color="text.secondary" component="div">not measured</Typography>
                        )}
                      </ButtonBase>
                    );
                  })}
                </Box>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                  Moduli in MPa. <Box component="span" sx={{ color: '#b26a00', fontWeight: 700 }}>Orange *</Box> = stuck at a
                  backcalculation limit, so not a true value.
                </Typography>
              </Card>

              <Card title="3 · Try a repair" dark>
                <Typography variant="body2" sx={{ color: '#c7dbea', mb: 2 }}>
                  What would new asphalt on top do to this point? The strain is recalculated with the same layered elastic
                  model as the backcalculation.
                </Typography>
                {!s ? (
                  <Typography variant="body2" sx={{ color: '#c7dbea' }}>Pick a measured point first.</Typography>
                ) : (
                  <>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>New asphalt on top: +{overlay} mm</Typography>
                    <Slider value={overlay} min={10} max={100} step={10} marks
                      onChange={(_, v) => { setOverlay(v); setResult(null); }} sx={{ color: '#f2c94c' }} aria-label="New asphalt on top" />
                    <Button variant="contained" onClick={run} disabled={busy}
                      sx={{ mb: 2, bgcolor: '#f2c94c', color: '#1b2430', '&:hover': { bgcolor: '#e0b73d' } }}
                    >
                      {busy ? 'Calculating…' : 'Calculate'}
                    </Button>
                    {err && <Alert severity="error" sx={{ mb: 1 }}>{err}</Alert>}
                    {result && (
                      <Box sx={{ bgcolor: '#fff', color: '#1b2430', borderRadius: 1.5, p: 1.5, fontSize: 14 }}>
                        <Box sx={{ mb: 1 }}>
                          With <b>+{overlay} mm</b> asphalt the strain goes from <b>{fmt(result.now.asphalt_tension_ue)}</b> to{' '}
                          <b>{fmt(result.scenario.asphalt_tension_ue)} µε</b>.
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                          <GradeChip grade={result.now.grade} /> → <GradeChip grade={result.scenario.grade} />
                        </Box>
                      </Box>
                    )}
                  </>
                )}
              </Card>
            </Box>
          )}

          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
            {region.name}: deflections corrected to 20 °C, moduli from the backcalculation (E1 asphalt; {LAYER_LABEL.E2}, {LAYER_LABEL.E3},
            {' '}{LAYER_LABEL.E4} resilient moduli of base, subbase and subgrade). Grades from the asphalt strain with the Finnish limits
            (Saarenketo &amp; Männistö 2024). Base and subbase materials are not in the data.
          </Typography>
        </>
      )}
    </Section>
  );
}

export default DigitalTwinPage;
