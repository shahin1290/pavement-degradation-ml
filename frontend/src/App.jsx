import { useState } from 'react';
import { Container, CssBaseline, ThemeProvider } from '@mui/material';

import theme from './theme';
import Header from './components/Header';
import Navigation from './components/Navigation';
import PredictorPage from './pages/PredictorPage';
import VariablesPage from './pages/VariablesPage';
import ObjectivePage from './pages/ObjectivePage';
import WorkPackagesPage from './pages/WorkPackagesPage';
import ResultsPage from './pages/ResultsPage';
import DigitalTwinPage from './pages/DigitalTwinPage';

// Tabs follow the project story: goal -> roadmap -> data -> backcalculation -> ML model -> digital twin.
// The first page opens by default. To add a page: create it in src/pages/ and add one line here.
const PAGES = [
  { id: 'objective', label: '🎯 Project Overview', component: ObjectivePage },
  { id: 'wp', label: '🗺️ Roadmap (WP0–WP4)', component: WorkPackagesPage },
  { id: 'variables', label: '📋 Input Data', component: VariablesPage },
  { id: 'results', label: '🧮 Backcalculation', component: ResultsPage },
  { id: 'predictor', label: '🤖 ML Model', component: PredictorPage },
  { id: 'twin', label: '🛰️ Digital Twin', component: DigitalTwinPage },
];

function App() {
  const [activeId, setActiveId] = useState(PAGES[0].id);
  const [preset, setPreset] = useState(null); // case sent from Results to the predictor
  const ActivePage = PAGES.find((p) => p.id === activeId).component;

  const openInPredictor = (caseData) => {
    setPreset(caseData);
    setActiveId('predictor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Container maxWidth="lg" sx={{ pb: 6 }}>
        <Header />
        <Navigation pages={PAGES} activeId={activeId} onChange={setActiveId} />
        <main>
          <ActivePage preset={preset} onOpenInPredictor={openInPredictor} />
        </main>
      </Container>
    </ThemeProvider>
  );
}

export default App;
