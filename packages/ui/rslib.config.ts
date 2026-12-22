
import { defineConfig } from '@rslib/core';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';

export default defineConfig({
  lib: [
    {
      format: 'esm',
      dts: true,
    },
  ],

  source: {
    entry: {
      index: './src/index.ts',
    },
  },

  plugins: [pluginReact()],

  output: {
    target: 'web',
    distPath: {
      root: 'dist',
    },
    copy: [
      {
        from: 'src/styles/index.css',
        to: 'index.css',
      },
    ],
  },

  tools: {
    postcss: {
      postcssOptions: {
        plugins: [tailwindcss()],
      },
    },
  },
});
