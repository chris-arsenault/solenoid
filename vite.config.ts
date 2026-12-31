import { defineConfig } from 'vite'
import { voltaflora } from 'voltaflora/vite'

export default defineConfig({
  base: './',
  plugins: [voltaflora()],
  build: { target: 'es2022' },
})
