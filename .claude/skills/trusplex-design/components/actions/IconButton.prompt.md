IconButton is a square icon-only control for toolbars, table rows, and card headers.

```jsx
<IconButton label="Copy record" onClick={copy}><CopyIcon /></IconButton>
<IconButton variant="secondary" label="Refresh"><RefreshIcon /></IconButton>
```

`label` is required (aria-label + title). Ghost by default; `secondary` when it must read as a standalone control. Pass a Lucide SVG as the child.
