import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import path from 'node:path';

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: {
      index: './src/index.ts',
      style: './src/index.css',
      'components/button': './src/components/button.tsx',
      'components/dialog': './src/components/dialog.tsx',
      'components/input': './src/components/input.tsx',
      'components/select': './src/components/select.tsx',
      'components/checkbox': './src/components/checkbox.tsx',
      'components/switch': './src/components/switch.tsx',
      'components/tabs': './src/components/tabs.tsx',
      'components/tooltip': './src/components/tooltip.tsx',
      'components/toast': './src/components/toast.tsx',
      'components/badge': './src/components/badge.tsx',
      'components/dropdown-menu': './src/components/dropdown-menu.tsx',
      'components/label': './src/components/label.tsx',
      'components/alert-dialog': './src/components/alert-dialog.tsx',
      'components/popover': './src/components/popover.tsx',
      'components/separator': './src/components/separator.tsx',
      'components/sidebar': './src/components/sidebar.tsx',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  output: {
    distPath: {
      root: './dist',
      js: './',
      css: './',
    },
    filename: {
      js: '[name].js',
      css: '[name].css',
    },
    cleanDistPath: true,
    sourceMap: true,
  },
  css: {
    cssModules: {
      auto: true,
    },
  },
  html: {
    inject: false,
  },
  tools: {
    postcss: {
      postcssOptions: {
        plugins: [tailwindcss()],
      },
    },
    rspack: {
      externals: ['react', 'react-dom', 'react/jsx-runtime'],
    },
  },
});
