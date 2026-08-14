Dialog — modal over a scrim. In Trusplex every destructive or linked write goes through one, showing the pre-apply diff.

```jsx
<Dialog open={open} title="Apply 2 linked changes" onClose={close}
  footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button onClick={apply}>Apply</Button></>}>
  <p>Enabling edge_proxy also rewrites 1 DNS record:</p>…
</Dialog>
```
