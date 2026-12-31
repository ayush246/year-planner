import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    // Plans live in the browser and the page is mostly WebGL, so there is nothing to render on a server.
    path: '**',
    renderMode: RenderMode.Client,
  },
];
