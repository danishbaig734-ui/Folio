import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import { protectInlineSmiles, remarkSmilesInline } from './remarkSmiles.ts';

test('remarkSmilesInline converts @smiles{...} in normal text into span with data-smiles', () => {
  const markdown = 'Benzene is @smiles{c1ccccc1} and ethanol is @smiles{CCO}.';
  const element = React.createElement(Markdown, {
    remarkPlugins: [remarkSmilesInline],
  }, markdown);

  const html = renderToStaticMarkup(element);
  assert.ok(html.includes('data-smiles="c1ccccc1"'));
  assert.ok(html.includes('data-smiles="CCO"'));
});

test('protectInlineSmiles preserves reaction SMILES with * and [C](*) without emphasis/link mangling', () => {
  const markdown = 'Cleavage: @smiles{[H]C(*)(*)*>>[C](*)(*)*.[H]} and `@smiles{[H]C(*)(*)*>>[C](*)(*)*.[H]}`.';
  const { markdown: protectedMd, tokens } = protectInlineSmiles(markdown);
  const element = React.createElement(Markdown, {
    remarkPlugins: [[remarkSmilesInline, { tokens }]],
  }, protectedMd);

  const html = renderToStaticMarkup(element);
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0], '[H]C(*)(*)*>>[C](*)(*)*.[H]');
  assert.ok(html.includes('data-smiles="[H]C(*)(*)*&gt;&gt;[C](*)(*)*.[H]"'));
  assert.ok(html.includes('<code>@smiles{[H]C(*)(*)*&gt;&gt;[C](*)(*)*.[H]}</code>'));
  assert.ok(!html.includes('<em>'));
  assert.ok(!html.includes('<a '));
});

test('protectInlineSmiles leaves fenced code blocks untouched', () => {
  const markdown = '```smiles\n@smiles{[H]C(*)(*)*>>[C](*)(*)*.[H]}\n```\nInline: @smiles{CC(=O)O>>CC=O}';
  const { markdown: protectedMd, tokens } = protectInlineSmiles(markdown);
  const element = React.createElement(Markdown, {
    remarkPlugins: [[remarkSmilesInline, { tokens }]],
  }, protectedMd);

  const html = renderToStaticMarkup(element);
  assert.deepEqual(tokens, ['CC(=O)O>>CC=O']);
  assert.ok(html.includes('data-smiles="CC(=O)O&gt;&gt;CC=O"'));
  assert.ok(html.includes('@smiles{[H]C(*)(*)*&gt;&gt;[C](*)(*)*.[H]}'));
});

test('remarkSmilesInline respects escape rule: code spans remain literal text', () => {
  const markdown = 'Example: `@smiles{c1ccccc1}` is not rendered as structure.';
  const element = React.createElement(Markdown, {
    remarkPlugins: [remarkSmilesInline],
  }, markdown);

  const html = renderToStaticMarkup(element);
  assert.ok(html.includes('<code>@smiles{c1ccccc1}</code>'));
  assert.ok(!html.includes('data-smiles'));
});

test('remarkSmilesInline leaves fenced code blocks untouched', () => {
  const markdown = '```\n@smiles{c1ccccc1}\n```';
  const element = React.createElement(Markdown, {
    remarkPlugins: [remarkSmilesInline],
  }, markdown);

  const html = renderToStaticMarkup(element);
  assert.ok(html.includes('@smiles{c1ccccc1}'));
  assert.ok(!html.includes('data-smiles'));
});
