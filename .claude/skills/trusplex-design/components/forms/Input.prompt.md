Input is the standard text field. DNS values, hostnames, tokens and other machine strings set `mono`.

```jsx
<Input label="Record name" placeholder="app.acme.dev" mono />
<Input label="DMARC policy" error="p=none is not a finished policy" mono defaultValue="v=DMARC1; p=none" />
```

Label renders as the uppercase mono micro-label. Focus is a violet border + soft ring; errors swap both to `--danger`.
