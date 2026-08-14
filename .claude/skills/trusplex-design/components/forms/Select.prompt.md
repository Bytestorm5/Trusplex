Select is a styled native dropdown matching Input's metrics.

```jsx
<Select label="Provider" options={["Cloudflare", "Route53", "deSEC"]} />
<Select label="Record type" options={[{value:"CNAME",label:"CNAME"},{value:"TXT",label:"TXT"}]} />
```

Uses the platform picker (native `<select>`), so it stays keyboard- and mobile-correct. Chevron is a mono glyph, not an icon.
