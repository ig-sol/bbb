import * as ReactDOM from 'react-dom/client';
import { ScreenshareAnnotationPlugin } from './plugin/ScreenshareAnnotationPlugin';

const uuid = document.currentScript?.getAttribute('uuid') || 'root';
const pluginName = document.currentScript?.getAttribute('pluginName') || 'KotoraScreenshareAnnotation';

const mountEl = document.getElementById(uuid);
if (mountEl) {
  const root = ReactDOM.createRoot(mountEl);
  root.render(
    <ScreenshareAnnotationPlugin
      pluginUuid={uuid}
      pluginName={pluginName}
    />,
  );
}
