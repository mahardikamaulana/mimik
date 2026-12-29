import '@/lib/core-env';
import '@/lib/ui-env';
import ReactDOM from 'react-dom/client';
import { pageLanguage } from '@/lib/page-language';
import { MicPermissionApp } from '@/ui/mic-permission/App';
import '@mimik/ui/global.css';

await pageLanguage();
ReactDOM.createRoot(document.getElementById('root')!).render(<MicPermissionApp />);
