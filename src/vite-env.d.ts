/// <reference types="vite/client" />

// Plugin cv-font-data-uri (vite.config.ts): la fuente como "data:font/woff2;base64,...".
declare module "*.woff2?base64" {
  const dataUri: string;
  export default dataUri;
}
