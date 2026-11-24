import { Component } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { PrefsProvider } from './context/PrefsContext';
import { ToastProvider } from './context/ToastContext';
import { RoomProvider } from './context/RoomContext';
import { ErrorScreen } from './screens/Status';
import './styles/global.css';

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error(error); } // eslint-disable-line no-console
  render() {
    if (this.state.failed) return <ErrorScreen onRetry={() => window.location.assign('/')} />;
    return this.props.children;
  }
}

// StrictMode is intentionally off: the room provider opens realtime channels,
// and dev-mode double-mounting would subscribe twice.
ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <PrefsProvider>
      <ToastProvider>
        <RoomProvider>
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
        </RoomProvider>
      </ToastProvider>
    </PrefsProvider>
  </BrowserRouter>
);
