import { Header } from './components/Header';
import { Transport } from './components/Transport';
import { Timeline } from './components/Timeline';
import { BottomPanel } from './components/BottomPanel';

export default function App() {
  return (
    <div className="app-layout">
      <Header />
      <Transport />
      <div className="workspace">
        <Timeline />
      </div>
      <BottomPanel />
    </div>
  );
}
