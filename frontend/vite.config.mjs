import {defineConfig} from 'vite';

export default defineConfig({
    // Write the font and icon into the code. A pane's own window is given the
    // styles as text, and cannot ask the application for files.
    build: {assetsInlineLimit: 256 * 1024},
});
