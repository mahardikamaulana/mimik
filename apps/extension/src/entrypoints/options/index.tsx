import '@/lib/core-env';
import '@/lib/ui-env';
import ReactDOM from 'react-dom/client';
import { pageLanguage } from '@/lib/page-language';
import { App } from '@/ui/options/App';
import '@/ui/options/index.css';

await pageLanguage();
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
