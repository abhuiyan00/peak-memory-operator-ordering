import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { TipProvider } from './ui.jsx';
import { RunProvider } from './run/RunContext.jsx';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><TipProvider><RunProvider><App /></RunProvider></TipProvider></StrictMode>);
