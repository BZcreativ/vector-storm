const token = name => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        storm: {
          ink: token('ink'),
          paper: token('paper'),
          lime: token('lime'),
          amber: token('amber'),
          vermilion: token('vermilion'),
          violet: token('violet'),
        },
      },
    },
  },
  plugins: [],
};
