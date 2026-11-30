---
snippet_name: 未填写参数标记测试
snippet_tags: [placeholder, 参数, 测试]
---

检查未填写参数的红色类型图标和变量名；填写、清空、重置后应同步变化，复制仍保留未填写项的原始定义。显式空默认值输出空字符串，数字零和纯空格都是实际值。

# 参数类型

```javascript
const preset = "@preset:text:ready@";
const name = "@name:text[填写名称]@";
const repeat = "@name@";
const count = "@n:number@";
const date = "@when:date(YYYY-MM-DD)@";
const empty = "@empty:text:@";
const zero = "@zero:number:0@";
const check = "@check:number@";
const literal = "@literal:text:okay@";
```

# Markdown

````markdown
# @title:text@

文件：`@date:date(YYYYMMDD)[e.g. 2026-10-10]@_@model:text[e.g. XGB248-88eac]@.xlsx`

正文：@plain:text@

```text
@inside:text@
```
````

# HTML

```html
<p>@caption:text@</p>
```

# 多行声明

```text
before @multi:text[第一行说明
第二行说明]@ after
```
