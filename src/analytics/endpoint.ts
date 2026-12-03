// The Pages frontend sends visit events to the same backend as the original postcard.
export const backendOrigin = import.meta.env.MODE === 'pages'
  ? (import.meta.env.VITE_ANALYTICS_ORIGIN || 'https://angelina-cinema-de-roses.aerialbag33.chatgpt.site').replace(/\/+$/, '')
  : '';
export const visitEndpoint = backendOrigin + '/api/visit';
