import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractMermaidViewBoxDimensions,
  getMermaidConfig,
  getMermaidThemeCss,
  getMermaidThemeVariables,
} from './mermaidRenderer.ts';

test('getMermaidConfig uses base theme with M3 light and dark tokens and flowchart polish', () => {
  const light = getMermaidConfig(false);
  assert.equal(light.theme, 'base');
  assert.equal(light.darkMode, false);
  assert.equal(light.securityLevel, 'strict');
  assert.equal(light.flowchart.useMaxWidth, false);
  assert.equal(light.flowchart.htmlLabels, true);
  assert.equal(light.flowchart.curve, 'basis');
  assert.ok(light.flowchart.padding >= 8 && light.flowchart.padding <= 10);
  assert.ok(light.flowchart.nodeSpacing >= 18 && light.flowchart.nodeSpacing <= 22);
  assert.ok(light.flowchart.rankSpacing >= 28 && light.flowchart.rankSpacing <= 34);

  const dark = getMermaidConfig(true);
  assert.equal(dark.theme, 'base');
  assert.equal(dark.darkMode, true);

  const lightVars = getMermaidThemeVariables(false);
  const darkVars = getMermaidThemeVariables(true);

  assert.equal(lightVars.primaryColor, '#d8e3f2');
  assert.equal(lightVars.primaryTextColor, '#191c20');
  assert.equal(lightVars.primaryBorderColor, '#c3c7cf');
  assert.equal(lightVars.lineColor, '#43474e');
  assert.equal(lightVars.background, 'transparent');
  assert.equal(lightVars.edgeLabelBackground, '#f1f4f9');
  assert.equal(lightVars.fontSize, '13px');

  assert.equal(darkVars.primaryColor, '#394857');
  assert.equal(darkVars.primaryTextColor, '#e1e2e8');
  assert.equal(darkVars.primaryBorderColor, '#43474e');
  assert.equal(darkVars.lineColor, '#c3c7cf');
  assert.equal(darkVars.background, 'transparent');
  assert.equal(darkVars.edgeLabelBackground, '#181c20');
  assert.equal(darkVars.fontSize, '13px');

  const css = getMermaidThemeCss(false);
  assert.ok(css.includes('rx: 10px'));
  assert.ok(css.includes('stroke-width: 1.3px'));
  assert.ok(css.includes('filter: none'));
  // Never force !important on fill/stroke so custom classDef colors stay intact
  assert.ok(!css.includes('!important'));
});

test('extractMermaidViewBoxDimensions parses valid viewBox and rejects invalid markup', () => {
  assert.deepEqual(extractMermaidViewBoxDimensions('<svg viewBox="0 0 420.5 180"></svg>'), {
    width: 420.5,
    height: 180,
  });
  assert.equal(extractMermaidViewBoxDimensions('<svg></svg>'), null);
});
