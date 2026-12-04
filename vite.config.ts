import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  resolve: {
    alias: [{find:/^onnxruntime-web$/,replacement:'onnxruntime-web/wasm'}],
  },
});
