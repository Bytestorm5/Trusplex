Button is the standard Trusplex action control — flat fills, 6px radius, Archivo 500, one primary per view.

```jsx
<Button onClick={apply}>Apply changes</Button>
<Button variant="secondary" size="sm">Re-read</Button>
<Button variant="danger">Delete zone</Button>
```

Variants: `primary` (violet, one per view), `secondary` (bordered card fill), `ghost` (bare), `danger` (soft red, fills on hover). Sizes 28/32/40px. Destructive writes always go through `danger` + a Dialog confirm.
