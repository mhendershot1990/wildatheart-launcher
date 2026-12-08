/// <reference types="vite/client" />

interface Window {
  launcher?: {
    platform: string;
    getVersion: () => Promise<string>;
  };
}
