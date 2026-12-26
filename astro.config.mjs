// @ts-check
import 'dotenv/config';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import node from '@astrojs/node';

import tailwindcss from '@tailwindcss/vite';

import react from '@astrojs/react';

// https://astro.build/config
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://elsablonartesania.com',
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [react(), mdx()],

  vite: {
    plugins: [tailwindcss()],
  },
});
