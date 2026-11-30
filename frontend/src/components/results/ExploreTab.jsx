import { useMemo, useState } from 'react';
import { Box, Button, Chip, MenuItem, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';

import { toRows, toCsv, downloadCsv } from '../../services/results';
import { useResults, Loading, SimpleTable, fmt, fmtPct } from './common';
import { useRegion } from '../../services/region';
import { LAYER_LABEL } from '../../services/layers';

const DEFL = ['D0', 'D130', 'D215', 'D300', 'D450', 'D600', 'D900', 'D1200', 'D1500'];
const DEFAULT_SURVEY_DATE = { 1: 'Aug 2022', 2: 'Sep 2023', 3: 'May 2024', 4: 'Sep 2024' };

// The standard backcalculation: deflections corrected to 20 °C (own-data coefficients), compromise limits.
// This is the ML training data (dataset.json, built by make_results_data.py).
/** Position along the road in km from the road key: '5V4D76180' -> 76.18 */
const posKm = (key) => {
  const m = /D(\d+)$/.exec(String(key || ''));
  return m ? Number(m[1]) / 1000 : null;
};
const limitText = (l) => ['E1', 'E2', 'E3', 'E4'].map((e) => `${LAYER_LABEL[e]} ${fmt(l[e][0])}–${fmt(l[e][1])}`).join(' · ');

/** Case in the shape the predictor page expects */
function toPredictorCase(r, region) {
  return {
    id: `results-${region}-${r.row_index}-${r.survey}`,
    fromResults: true,
    label: `${region}: row ${r.row_index}, survey ${r.survey} (${r.key})${r.poor_fit ? ' — poor fit' : ''}`,
    inputs: Object.fromEntries([...DEFL, 'thk1_mm', 'thk2_mm', 'thk3_mm'].map((c) => [c, r[c]])),
    backcalc: { E1: r.E1, E2: r.E2, E3: r.E3, E4: r.E4 },
  };
}

/** Modulus value; orange when it sits on a limit. */
function Modulus({ e, v, limits }) {
  const [lo, hi] = limits[e];
  const at = v <= lo * 1.005 ? 'lower' : v >= hi * 0.995 ? 'upper' : null;
  if (!at) return fmt(v);
  return (
    <Tooltip title={`On the ${at} limit (${fmt(at === 'lower' ? lo : hi)} MPa)`}>
      <Box component="span" sx={{ color: 'warning.main', fontWeight: 700 }}>{fmt(v)}</Box>
    </Tooltip>
  );
}

function ExploreTab({ onOpenInPredictor }) {
  const { data, error } = useResults('dataset');
  const region = useRegion();
  const SURVEY_DATE = data?.surveys || DEFAULT_SURVEY_DATE;
  const rows = useMemo(() => (data ? toRows(data.columns) : []), [data]);
  const [survey, setSurvey] = useState('all');
  const [fit, setFit] = useState('all');
  const [road, setRoad] = useState('all');

  // Roads sorted by number, with their number of bowls
  const roads = useMemo(() => {
    const n = {};
    rows.forEach((r) => { n[r.road] = (n[r.road] || 0) + 1; });
    return Object.keys(n).sort((a, b) => parseFloat(a) - parseFloat(b)).map((k) => ({ road: k, n: n[k] }));
  }, [rows]);

  const filtered = useMemo(() => rows.filter((r) =>
    (survey === 'all' || r.survey === survey)
    && (road === 'all' || r.road === road)
    && (fit === 'all' || (fit === 'good' ? !r.poor_fit : r.poor_fit))), [rows, survey, road, fit]);

  // usable bowls with a modulus at a limit (overall and per layer)
  const lim = useMemo(() => {
    const usable = rows.filter((r) => !r.poor_fit);
    const at = usable.filter((r) => r.at_limit);
    const per = Object.fromEntries(['E1', 'E2', 'E3', 'E4'].map((e) => [e, usable.filter((r) => (r.at_limit || '').includes(`${e}_`)).length]));
    return { usable: usable.length, at: at.length, clean: usable.length - at.length, per };
  }, [rows]);

  if (!data) return <Loading error={error} />;

  const columns = [
    {
      key: 'row_index', label: 'Row', align: 'left',
      format: (v, r) => <Tooltip title={`Road key ${r.key}`}><span>{v}</span></Tooltip>,
    },
    {
      key: 'road', label: 'Road', align: 'left',
      format: (v, r) => (
        <Tooltip title={`Road key ${r.key}`}>
          <span><b>{v}</b>{posKm(r.key) != null && (
            <Box component="span" sx={{ color: 'text.secondary' }}> · km {fmt(posKm(r.key), 2)}</Box>
          )}</span>
        </Tooltip>
      ),
    },
    {
      key: 'survey', label: 'Survey', align: 'center',
      format: (v) => <span>{v} <Box component="span" sx={{ color: 'text.secondary' }}>({SURVEY_DATE[v]})</Box></span>,
    },
    {
      key: 'thk', label: 'h1 / h2 / h3 (mm)', align: 'center',
      format: (_, r) => (
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {fmt(r.thk1_mm)} / {fmt(r.thk2_mm)} / {fmt(r.thk3_mm)}
        </Box>
      ),
    },
    { key: 'asphalt_temp_C', label: 'Asphalt temp.', format: (v) => (v == null ? '–' : `${fmt(v, 1)} °C`) },
    ...['E1', 'E2', 'E3', 'E4'].map((e) => ({ key: e, label: LAYER_LABEL[e], format: (v) => <Modulus e={e} v={v} limits={data.limits} /> })),
    {
      key: 'rms_pct', label: 'Fit (RMS)', align: 'center',
      format: (v, r) => (
        <Chip
          size="small"
          color={r.poor_fit ? 'warning' : 'success'}
          variant={r.poor_fit ? 'filled' : 'outlined'}
          label={`${fmt(v, 1)}%`}
          sx={{ minWidth: 64 }}
        />
      ),
    },
  ];
  if (onOpenInPredictor) {
    columns.push({
      key: 'predict', label: '', align: 'center',
      format: (_, r) => (
        <Button size="small" variant="outlined" sx={{ py: 0, minWidth: 0, px: 1.25 }}
          onClick={() => onOpenInPredictor(toPredictorCase(r, region.name))}>
          Predict
        </Button>
      ),
    });
  }

  return (
    <>
      <Box sx={{ p: 1.5, mb: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
        <Typography variant="body2"><b>Deflections corrected to 20 °C, compromise limits</b></Typography>
        <Typography variant="body2" color="text.secondary">Limits (MPa): {limitText(data.limits)}</Typography>
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          <b>{fmt(data.total.good_fit)}</b> of {fmt(data.total.cases)} cases fit within 5%{' '}
          (<b>{fmtPct((100 * data.total.good_fit) / data.total.cases)}</b>), median fit {fmt(data.total.median_rms, 2)}%.
        </Typography>
        {lim.usable > 0 && (
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            Of these, <b>{fmt(lim.at)}</b> (<b>{fmtPct((100 * lim.at) / lim.usable)}</b>) have a modulus at a limit
            {' '}({['E1', 'E2', 'E3', 'E4'].map((e) => `${LAYER_LABEL[e]} ${fmtPct((100 * lim.per[e]) / lim.usable)}`).join(' · ')});
            {' '}<b>{fmt(lim.clean)}</b> (<b>{fmtPct((100 * lim.clean) / data.total.cases)}</b> of all cases) fit within 5% with no modulus at a limit.
          </Typography>
        )}
      </Box>
      <Typography color="text.secondary" sx={{ mb: 1 }}>
        All backcalculated {region.name} cases (4 layers). Layer moduli E1, Mr2, Mr3, Mr4 in MPa. Click <strong>Predict</strong> to
        compare the ML model with the backcalculation for any case.
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 2 }}>
        <Chip size="small" color="success" variant="outlined" label="good fit: RMS ≤ 5% (usable)" />
        <Chip size="small" color="warning" label="poor fit: RMS > 5%" />
        <Typography variant="body2" sx={{ color: 'warning.main', fontWeight: 700 }}>orange modulus</Typography>
        <Typography variant="body2" color="text.secondary">= on a limit</Typography>
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', mb: 2 }}>
        <TextField select size="small" label="Survey" value={survey} onChange={(e) => setSurvey(e.target.value)} sx={{ minWidth: 190 }}>
          <MenuItem value="all">All surveys ({fmt(rows.filter((r) => road === 'all' || r.road === road).length)})</MenuItem>
          {[1, 2, 3, 4].map((s) => (
            <MenuItem key={s} value={s}>
              Survey {s} — {SURVEY_DATE[s]} ({fmt(rows.filter((r) => r.survey === s && (road === 'all' || r.road === road)).length)})
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Road" value={road} onChange={(e) => setRoad(e.target.value)} sx={{ minWidth: 150 }}>
          <MenuItem value="all">All roads</MenuItem>
          {roads.map((x) => <MenuItem key={x.road} value={x.road}>Road {x.road} ({fmt(x.n)})</MenuItem>)}
        </TextField>
        <ToggleButtonGroup size="small" exclusive value={fit} onChange={(_, v) => v && setFit(v)}>
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="good">Good fits</ToggleButton>
          <ToggleButton value="poor">Poor fits</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary">{fmt(filtered.length)} cases</Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" variant="outlined"
          onClick={() => downloadCsv('backcalc_results_compromise.csv', toCsv(filtered, Object.keys(data.columns)))}>
          Download CSV
        </Button>
      </Box>

      <SimpleTable rows={filtered} columns={columns} perPage={25} />
    </>
  );
}

export default ExploreTab;
