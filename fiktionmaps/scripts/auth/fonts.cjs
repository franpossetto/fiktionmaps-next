module.exports = new Proxy(
  {},
  {
    get: () => `/* latin */
@font-face {font-family: Test; src: url(https://example.org/font.woff2) format('woff2');}`,
  },
)
