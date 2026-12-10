import type { Config } from 'tailwindcss';

export default <Partial<Config>>{
  content: [
    './app.vue',
    './components/**/*.{vue,ts}',
    './layouts/**/*.vue',
    './pages/**/*.vue',
  ],
  theme: {
    extend: {
      colors: {
        forest: '#0F172A',
        sea: '#2563EB',
        mint: '#DBEAFE',
        cream: '#FFFFFF',
        canvas: '#F8FAFC',
        charcoal: '#0F172A',
        sage: '#475569',
        primary: {
          DEFAULT: '#2563EB',
          hover: '#1D4ED8',
          soft: '#EFF6FF',
        },
        navy: '#0F172A',
        status: {
          success: '#166534',
          warning: '#92400E',
          danger: '#B42318',
          info: '#1D4ED8',
        },
      },
      boxShadow: {
        panel: '0 4px 12px -2px rgba(15, 23, 42, 0.08)',
      },
    },
  },
  plugins: [],
};
