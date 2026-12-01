import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LanguageIcon } from '../src/features/snippets/LanguageIcon';

const render = (language: string) => renderToStaticMarkup(createElement(LanguageIcon, { language }));

describe('代码语言 Logo', () => {
  it('常用别名与大小写对应同一语言 Logo', () => {
    expect(render(' py ')).toBe(render('PYTHON'));
    expect(render('js')).toBe(render('javascript'));
    expect(render('tsx')).toBe(render('typescript'));
    expect(render('sh')).toBe(render('bash'));
    expect(render('batch')).toBe(render('bat'));
    expect(render('cmd')).toBe(render('bat'));
    expect(render('c++')).toBe(render('cpp'));
    for (const alias of ['cs', 'c#', 'CSharp']) expect(render(alias)).toBe(render('csharp'));
    for (const alias of ['ps', 'ps1', 'pwsh']) expect(render(alias)).toBe(render('powershell'));
  });
  it('缺失、未知类型与对象属性名使用通用图标', () => {
    for (const language of ['', 'text', 'unknown-custom-language', '__proto__', 'constructor']) {
      expect(render(language)).toContain('data-language-icon="fallback"');
    }
  });
  it('Logo 是装饰图标，不改变 Tab 名称的可访问性', () => {
    expect(render('python')).toContain('aria-hidden="true"');
    expect(render('python')).toContain('data-language-icon="python"');
    expect(render('bash')).toContain('data-language-icon="bash-prompt"');
    expect(render('bash')).toContain('stroke="currentColor"');
  });
  it('新增语言保留 SVG 坐标和镂空，SQL 使用独立数据库图形', () => {
    for (const language of ['csharp', 'powershell']) {
      expect(render(language)).toContain('viewBox="0 0 128 128"');
      expect(render(language)).toContain('fill-rule="evenodd"');
      expect(render(language)).toContain(`data-language-icon="${language}"`);
    }
    expect(render('sql')).toContain('data-language-icon="sql"');
    expect(render('sql')).toContain('stroke="#336791"');
  });
});
