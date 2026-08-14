Toast — write confirmations and check results; stack bottom-right, auto-dismiss ~5s.

```jsx
<Toast tone="ok" title="Record applied" description="CNAME app.acme.dev — audited as you" onDismiss={hide} />
<Toast tone="danger" title="Write failed" description="Token lacks zone:edit scope" />
```
