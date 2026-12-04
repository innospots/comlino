// Pactor README-style runtime entry; actual Module imports generated at build time.
import { createPactorApplication } from '@pactor-app/app';
import '@pactor-app/ui/styles.css';
createPactorApplication({ appId: 'example-saas', api: { baseURL: '/api/runtime' } }).mount('#root');
