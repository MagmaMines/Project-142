import assert from 'node:assert';
import React from 'react';
import { renderToString } from 'react-dom/server';
import styledModule, { ServerStyleSheet } from 'styled-components';
import { CacheProvider, jsx } from '@emotion/react';
import createEmotionServer from '@emotion/server/create-instance';
import createCache from '@emotion/cache';
import emotionStyled from '@emotion/styled';
const styled = styledModule.default || styledModule;
const h = React.createElement;
const Button = styled.button`color: ${p => (p.$primary ? 'white' : 'black')}; padding: 4px;`;
const sheet = new ServerStyleSheet();
try {
  const html = renderToString(sheet.collectStyles(h(Button, { $primary: true }, 'Go')));
  const tags = sheet.getStyleTags();
  assert.match(html, /<button class="[^"]+">Go<\/button>/);
  assert.match(tags, /color:white;padding:4px;/);
} finally { sheet.seal(); }
const cache = createCache({ key: 'css' });
const { extractCriticalToChunks, constructStyleTagsFromChunks } = createEmotionServer(cache);
const Box = (emotionStyled.default || emotionStyled)('div')({ display: 'flex', gap: 8 });
const html = renderToString(h(CacheProvider, { value: cache }, h(Box, null, 'x')));
const styles = constructStyleTagsFromChunks(extractCriticalToChunks(html));
assert.match(html, /class="css-[a-z0-9]+"/); assert.match(styles, /display:flex;gap:8px;/);
console.log('PASS css-in-js');
