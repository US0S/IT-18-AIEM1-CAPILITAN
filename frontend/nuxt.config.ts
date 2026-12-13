export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  srcDir: './',
  devtools: { enabled: true },
  modules: ['@pinia/nuxt'],
  css: ['~/assets/css/main.css'],
  postcss: {
    plugins: {
      tailwindcss: {},
      autoprefixer: {},
    },
  },
  devServer: { port: 3001 },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'NexusBank – Group Banking for Student Groups',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content: 'NexusBank is a demo group wallet system for student organizations. Demo accounts only, no real money.',
        },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
        },
      ],
    },
  },
  runtimeConfig: {
    public: {
      apiBaseUrl:
        process.env.NUXT_PUBLIC_API_BASE_URL ||
        process.env.NUXT_PUBLIC_API_BASE ||
        'https://it-18-aiem-1-capilitan.vercel.app/api',
      appEnv: process.env.NUXT_PUBLIC_APP_ENV || 'development',
    },
  },
  typescript: { strict: true, typeCheck: true },
});
