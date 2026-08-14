/* @ds-bundle: {"format":4,"namespace":"TrusplexDesignSystem_143d69","components":[{"name":"Button","sourcePath":"components/actions/Button.jsx"},{"name":"IconButton","sourcePath":"components/actions/IconButton.jsx"},{"name":"Badge","sourcePath":"components/display/Badge.jsx"},{"name":"CapabilityChip","sourcePath":"components/display/CapabilityChip.jsx"},{"name":"Card","sourcePath":"components/display/Card.jsx"},{"name":"StatusDot","sourcePath":"components/display/StatusDot.jsx"},{"name":"Tag","sourcePath":"components/display/Tag.jsx"},{"name":"TierBadge","sourcePath":"components/display/TierBadge.jsx"},{"name":"Toast","sourcePath":"components/feedback/Toast.jsx"},{"name":"Checkbox","sourcePath":"components/forms/Checkbox.jsx"},{"name":"Input","sourcePath":"components/forms/Input.jsx"},{"name":"Radio","sourcePath":"components/forms/Radio.jsx"},{"name":"Select","sourcePath":"components/forms/Select.jsx"},{"name":"Switch","sourcePath":"components/forms/Switch.jsx"},{"name":"Tabs","sourcePath":"components/navigation/Tabs.jsx"},{"name":"Dialog","sourcePath":"components/overlay/Dialog.jsx"},{"name":"Tooltip","sourcePath":"components/overlay/Tooltip.jsx"}],"sourceHashes":{"components/actions/Button.jsx":"38779ce95f88","components/actions/IconButton.jsx":"3fc9f205930f","components/display/Badge.jsx":"e08f2453bea4","components/display/CapabilityChip.jsx":"7b4eb383708d","components/display/Card.jsx":"b6176a3b879d","components/display/StatusDot.jsx":"3b70b8cc1065","components/display/Tag.jsx":"c761a66cd4c5","components/display/TierBadge.jsx":"7450c6a1a02f","components/feedback/Toast.jsx":"84911f91ffd1","components/forms/Checkbox.jsx":"422629ac703c","components/forms/Input.jsx":"fcaabe43abc0","components/forms/Radio.jsx":"932a854829d8","components/forms/Select.jsx":"55f2996ab04d","components/forms/Switch.jsx":"079f39f2522e","components/navigation/Tabs.jsx":"4993f8df92f8","components/overlay/Dialog.jsx":"f7282af911b4","components/overlay/Tooltip.jsx":"442adba037fa","ui_kits/dashboard/AgentScreen.jsx":"6e2f896fe0a2","ui_kits/dashboard/AuditScreen.jsx":"bafc3e7c646f","ui_kits/dashboard/DnsScreen.jsx":"b3cd588dd6bb","ui_kits/dashboard/OverviewScreen.jsx":"6d3789ae7f4b","ui_kits/dashboard/PortabilityScreen.jsx":"08f645ccc32b","ui_kits/dashboard/Sidebar.jsx":"0eae022aa645","ui_kits/dashboard/data.js":"c335bd57ffa6","ui_kits/website/Hero.jsx":"10409acd0a1b","ui_kits/website/Sections.jsx":"a99cf506fe47"},"inlinedExternals":[],"unexposedExports":[{"name":"ensureTpxCss","sourcePath":"components/actions/Button.jsx"}]} */

(() => {

const __ds_ns = (window.TrusplexDesignSystem_143d69 = window.TrusplexDesignSystem_143d69 || {});

const __ds_scope = {};

(__ds_ns.__errors = __ds_ns.__errors || []);

// components/actions/Button.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:var(--radius-2);font-family:var(--font-sans);font-weight:500;cursor:pointer;border:1px solid transparent;transition:background var(--dur-1) var(--ease),border-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease);white-space:nowrap}
.tpx-btn:focus-visible{outline:none;box-shadow:var(--ring)}
.tpx-btn:active:not(:disabled){transform:translateY(1px)}
.tpx-btn:disabled{opacity:.45;cursor:not-allowed}
.tpx-btn--sm{height:28px;padding:0 10px;font-size:12.5px}
.tpx-btn--md{height:var(--control-h);padding:0 14px;font-size:13px}
.tpx-btn--lg{height:var(--control-h-lg);padding:0 18px;font-size:14px}
.tpx-btn--primary{background:var(--accent);color:var(--accent-fg)}
.tpx-btn--primary:hover:not(:disabled){background:var(--accent-hover)}
.tpx-btn--secondary{background:var(--surface-card);border-color:var(--border-2);color:var(--text-heading)}
.tpx-btn--secondary:hover:not(:disabled){background:var(--surface-raised)}
.tpx-btn--ghost{background:transparent;color:var(--text-body)}
.tpx-btn--ghost:hover:not(:disabled){background:var(--surface-raised);color:var(--text-heading)}
.tpx-btn--danger{background:var(--danger-soft);border-color:var(--danger);color:var(--danger)}
.tpx-btn--danger:hover:not(:disabled){background:var(--danger);color:var(--accent-fg)}
.tpx-btn .tpx-btn-icon{display:inline-flex;width:14px;height:14px}
.tpx-btn .tpx-btn-icon svg{width:14px;height:14px}`;
function ensureTpxCss(id, text) {
  if (typeof document === "undefined" || document.getElementById(id)) return;
  const s = document.createElement("style");
  s.id = id;
  s.textContent = text;
  document.head.appendChild(s);
}
function Button({
  variant = "primary",
  size = "md",
  icon,
  children,
  className = "",
  ...rest
}) {
  ensureTpxCss("tpx-button-css", css);
  return /*#__PURE__*/React.createElement("button", _extends({
    className: `tpx-btn tpx-btn--${variant} tpx-btn--${size} ${className}`
  }, rest), icon ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-btn-icon"
  }, icon) : null, children);
}
Object.assign(__ds_scope, { ensureTpxCss, Button });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/actions/Button.jsx", error: String((e && e.message) || e) }); }

// components/actions/IconButton.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-iconbtn{display:inline-flex;align-items:center;justify-content:center;border-radius:var(--radius-2);cursor:pointer;border:1px solid transparent;background:transparent;color:var(--text-muted);transition:background var(--dur-1) var(--ease),color var(--dur-1) var(--ease)}
.tpx-iconbtn:hover:not(:disabled){background:var(--surface-raised);color:var(--text-heading)}
.tpx-iconbtn:focus-visible{outline:none;box-shadow:var(--ring)}
.tpx-iconbtn:disabled{opacity:.45;cursor:not-allowed}
.tpx-iconbtn--secondary{background:var(--surface-card);border-color:var(--border-2);color:var(--text-body)}
.tpx-iconbtn--sm{width:28px;height:28px}.tpx-iconbtn--md{width:32px;height:32px}.tpx-iconbtn--lg{width:40px;height:40px}
.tpx-iconbtn svg{width:15px;height:15px}`;
function IconButton({
  variant = "ghost",
  size = "md",
  label,
  children,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-iconbtn-css", css);
  return /*#__PURE__*/React.createElement("button", _extends({
    "aria-label": label,
    title: label,
    className: `tpx-iconbtn tpx-iconbtn--${variant} tpx-iconbtn--${size} ${className}`
  }, rest), children);
}
Object.assign(__ds_scope, { IconButton });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/actions/IconButton.jsx", error: String((e && e.message) || e) }); }

// components/display/Badge.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-badge{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--radius-1);font:500 11.5px var(--font-sans);border:1px solid transparent}
.tpx-badge--neutral{background:var(--surface-raised);color:var(--text-body)}
.tpx-badge--ok{background:var(--ok-soft);color:var(--ok)}
.tpx-badge--warn{background:var(--warn-soft);color:var(--warn)}
.tpx-badge--danger{background:var(--danger-soft);color:var(--danger)}
.tpx-badge--info{background:var(--info-soft);color:var(--info)}
.tpx-badge--accent{background:var(--accent-soft);color:var(--accent-hover)}
[data-theme="light"] .tpx-badge--accent{color:var(--accent)}`;
function Badge({
  tone = "neutral",
  children,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-badge-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-badge tpx-badge--${tone} ${className}`
  }, rest), children);
}
Object.assign(__ds_scope, { Badge });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Badge.jsx", error: String((e && e.message) || e) }); }

// components/display/Card.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-card{background:var(--surface-card);border:1px solid var(--border-1);border-radius:var(--radius-3);box-shadow:var(--shadow-1)}
.tpx-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border-1)}
.tpx-card-title{font:var(--text-h3);color:var(--text-heading)}
.tpx-card-body{padding:16px}
.tpx-card--flush .tpx-card-body{padding:0}`;
function Card({
  title,
  actions,
  flush,
  children,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-card-css", css);
  return /*#__PURE__*/React.createElement("section", _extends({
    className: `tpx-card ${flush ? "tpx-card--flush" : ""} ${className}`
  }, rest), title || actions ? /*#__PURE__*/React.createElement("header", {
    className: "tpx-card-head"
  }, title ? /*#__PURE__*/React.createElement("h3", {
    className: "tpx-card-title"
  }, title) : /*#__PURE__*/React.createElement("span", null), actions ? /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 8
    }
  }, actions) : null) : null, /*#__PURE__*/React.createElement("div", {
    className: "tpx-card-body"
  }, children));
}
Object.assign(__ds_scope, { Card });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Card.jsx", error: String((e && e.message) || e) }); }

// components/display/StatusDot.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-dot{display:inline-flex;align-items:center;gap:7px;font:var(--text-small);color:var(--text-body)}
.tpx-dot-i{width:8px;height:8px;border-radius:999px;flex:none;position:relative}
.tpx-dot-i--pulse::after{content:"";position:absolute;inset:-3px;border-radius:999px;border:1px solid currentColor;opacity:0;animation:tpxPulse 2s var(--ease) infinite}
@keyframes tpxPulse{0%{transform:scale(.6);opacity:.8}70%{transform:scale(1.4);opacity:0}100%{opacity:0}}`;
const COLORS = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  info: "var(--info)",
  idle: "var(--fg-3)"
};
function StatusDot({
  status = "ok",
  pulse,
  label,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-dot-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-dot ${className}`
  }, rest), /*#__PURE__*/React.createElement("span", {
    className: `tpx-dot-i ${pulse ? "tpx-dot-i--pulse" : ""}`,
    style: {
      background: COLORS[status],
      color: COLORS[status]
    }
  }), label ? /*#__PURE__*/React.createElement("span", null, label) : null);
}
Object.assign(__ds_scope, { StatusDot });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/StatusDot.jsx", error: String((e && e.message) || e) }); }

// components/display/Tag.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-tag{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:var(--radius-1);background:var(--surface-card);border:1px solid var(--border-1);color:var(--text-body);font:400 12px var(--font-sans)}
.tpx-tag--mono{font:400 11.5px var(--font-mono)}
.tpx-tag-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 12px var(--font-mono);line-height:1}
.tpx-tag-x:hover{color:var(--danger)}`;
function Tag({
  mono,
  onRemove,
  children,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-tag-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-tag ${mono ? "tpx-tag--mono" : ""} ${className}`
  }, rest), children, onRemove ? /*#__PURE__*/React.createElement("button", {
    className: "tpx-tag-x",
    "aria-label": "Remove",
    onClick: onRemove
  }, "\xD7") : null);
}
Object.assign(__ds_scope, { Tag });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Tag.jsx", error: String((e && e.message) || e) }); }

// components/display/TierBadge.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-tier{display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 7px;border-radius:var(--radius-1);font:400 11px var(--font-mono)}
.tpx-tier--1{background:var(--t1-soft);color:var(--t1)}
.tpx-tier--2{background:var(--t2-soft);color:var(--t2)}
.tpx-tier--3{background:var(--t3-soft);color:var(--t3)}
.tpx-tier--4{background:var(--t4-soft);color:var(--t4)}
[data-theme="light"] .tpx-tier--4{color:var(--accent)}`;
const NAMES = {
  1: "Normalize",
  2: "Wrap",
  3: "Passthrough",
  4: "Capture"
};
function TierBadge({
  tier = 1,
  compact,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-tier-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-tier tpx-tier--${tier} ${className}`,
    title: `T${tier} — ${NAMES[tier]}`
  }, rest), "T", tier, compact ? null : /*#__PURE__*/React.createElement("span", null, " ", NAMES[tier]));
}
Object.assign(__ds_scope, { TierBadge });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/TierBadge.jsx", error: String((e && e.message) || e) }); }

// components/display/CapabilityChip.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-cap{display:inline-flex;align-items:center;gap:8px;height:24px;padding:0 9px;border-radius:var(--radius-1);background:var(--surface-card);border:1px solid var(--border-1)}
.tpx-cap-id{font:400 12px var(--font-mono);color:var(--text-heading)}
.tpx-cap-provider{font:400 11px var(--font-sans);color:var(--text-muted)}`;
function CapabilityChip({
  id,
  tier,
  provider,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-cap-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-cap ${className}`
  }, rest), /*#__PURE__*/React.createElement("span", {
    className: "tpx-cap-id"
  }, id), provider ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-cap-provider"
  }, provider) : null, tier ? /*#__PURE__*/React.createElement(__ds_scope.TierBadge, {
    tier: tier,
    compact: true
  }) : null);
}
Object.assign(__ds_scope, { CapabilityChip });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/CapabilityChip.jsx", error: String((e && e.message) || e) }); }

// components/feedback/Toast.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-toast{display:flex;align-items:flex-start;gap:10px;width:340px;background:var(--surface-raised);border:1px solid var(--border-2);border-radius:var(--radius-2);padding:12px 14px;box-shadow:var(--shadow-2);animation:tpxToastIn var(--dur-2) var(--ease)}
.tpx-toast-title{font:600 13px var(--font-sans);color:var(--text-heading)}
.tpx-toast-desc{font:var(--text-small);color:var(--text-body);margin-top:2px}
.tpx-toast-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 13px var(--font-mono);margin-left:auto;padding:0 2px}
.tpx-toast-x:hover{color:var(--text-heading)}
@keyframes tpxToastIn{from{opacity:0;transform:translateY(6px)}}`;
function Toast({
  tone = "info",
  title,
  description,
  onDismiss,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-toast-css", css);
  return /*#__PURE__*/React.createElement("div", _extends({
    role: "status",
    className: `tpx-toast ${className}`
  }, rest), /*#__PURE__*/React.createElement("span", {
    style: {
      paddingTop: 3
    }
  }, /*#__PURE__*/React.createElement(__ds_scope.StatusDot, {
    status: tone
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "tpx-toast-title"
  }, title), description ? /*#__PURE__*/React.createElement("div", {
    className: "tpx-toast-desc"
  }, description) : null), onDismiss ? /*#__PURE__*/React.createElement("button", {
    className: "tpx-toast-x",
    "aria-label": "Dismiss",
    onClick: onDismiss
  }, "\u2715") : null);
}
Object.assign(__ds_scope, { Toast });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/feedback/Toast.jsx", error: String((e && e.message) || e) }); }

// components/forms/Checkbox.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-check{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-check input{position:absolute;opacity:0;width:0;height:0}
.tpx-check-box{width:16px;height:16px;border:1px solid var(--border-2);border-radius:var(--radius-1);background:var(--surface-page);display:inline-flex;align-items:center;justify-content:center;transition:background var(--dur-1) var(--ease),border-color var(--dur-1) var(--ease);flex:none}
.tpx-check-box svg{width:10px;height:10px;stroke:var(--accent-fg);stroke-width:3;fill:none;opacity:0;transition:opacity var(--dur-1) var(--ease)}
.tpx-check:hover .tpx-check-box{border-color:var(--fg-3)}
.tpx-check input:checked + .tpx-check-box{background:var(--accent);border-color:var(--accent)}
.tpx-check input:checked + .tpx-check-box svg{opacity:1}
.tpx-check input:focus-visible + .tpx-check-box{box-shadow:var(--ring)}
.tpx-check--disabled{opacity:.45;cursor:not-allowed}`;
function Checkbox({
  label,
  disabled,
  className = "",
  style,
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-check-css", css);
  return /*#__PURE__*/React.createElement("label", {
    className: `tpx-check ${disabled ? "tpx-check--disabled" : ""} ${className}`,
    style: style
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "checkbox",
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "tpx-check-box"
  }, /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 12 12"
  }, /*#__PURE__*/React.createElement("path", {
    d: "M2 6.5L4.5 9L10 3"
  }))), label ? /*#__PURE__*/React.createElement("span", null, label) : null);
}
Object.assign(__ds_scope, { Checkbox });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Checkbox.jsx", error: String((e && e.message) || e) }); }

// components/forms/Input.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-field{display:flex;flex-direction:column;gap:6px}
.tpx-field-label{font:var(--text-label);letter-spacing:var(--tracking-label);text-transform:uppercase;color:var(--text-muted)}
.tpx-input{height:var(--control-h);padding:0 10px;background:var(--surface-page);border:1px solid var(--border-2);border-radius:var(--radius-2);color:var(--text-heading);font:400 13px var(--font-sans);transition:border-color var(--dur-1) var(--ease)}
.tpx-input::placeholder{color:var(--text-muted)}
.tpx-input:hover:not(:disabled){border-color:var(--fg-3)}
.tpx-input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.tpx-input:disabled{opacity:.45;cursor:not-allowed}
.tpx-input--mono{font:var(--font-code)}
.tpx-input--error{border-color:var(--danger)}
.tpx-input--error:focus{border-color:var(--danger);box-shadow:0 0 0 3px var(--danger-soft)}
.tpx-field-hint{font:var(--text-small);color:var(--text-muted)}
.tpx-field-error{font:var(--text-small);color:var(--danger)}`;
function Input({
  label,
  hint,
  error,
  mono,
  className = "",
  style,
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-input-css", css);
  const input = /*#__PURE__*/React.createElement("input", _extends({
    className: `tpx-input ${mono ? "tpx-input--mono" : ""} ${error ? "tpx-input--error" : ""} ${className}`
  }, rest));
  if (!label && !hint && !error) return input;
  return /*#__PURE__*/React.createElement("label", {
    className: "tpx-field",
    style: style
  }, label ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-field-label"
  }, label) : null, input, error ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-field-error"
  }, error) : hint ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-field-hint"
  }, hint) : null);
}
Object.assign(__ds_scope, { Input });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Input.jsx", error: String((e && e.message) || e) }); }

// components/forms/Radio.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-radio{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-radio input{position:absolute;opacity:0;width:0;height:0}
.tpx-radio-dot{width:16px;height:16px;border:1px solid var(--border-2);border-radius:999px;background:var(--surface-page);display:inline-flex;align-items:center;justify-content:center;transition:border-color var(--dur-1) var(--ease);flex:none}
.tpx-radio-dot::after{content:"";width:8px;height:8px;border-radius:999px;background:var(--accent);transform:scale(0);transition:transform var(--dur-1) var(--ease)}
.tpx-radio:hover .tpx-radio-dot{border-color:var(--fg-3)}
.tpx-radio input:checked + .tpx-radio-dot{border-color:var(--accent)}
.tpx-radio input:checked + .tpx-radio-dot::after{transform:scale(1)}
.tpx-radio input:focus-visible + .tpx-radio-dot{box-shadow:var(--ring)}
.tpx-radio--disabled{opacity:.45;cursor:not-allowed}`;
function Radio({
  label,
  disabled,
  className = "",
  style,
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-radio-css", css);
  return /*#__PURE__*/React.createElement("label", {
    className: `tpx-radio ${disabled ? "tpx-radio--disabled" : ""} ${className}`,
    style: style
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "radio",
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "tpx-radio-dot"
  }), label ? /*#__PURE__*/React.createElement("span", null, label) : null);
}
Object.assign(__ds_scope, { Radio });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Radio.jsx", error: String((e && e.message) || e) }); }

// components/forms/Select.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-select-wrap{position:relative;display:inline-flex;width:100%}
.tpx-select{appearance:none;width:100%;height:var(--control-h);padding:0 28px 0 10px;background:var(--surface-page);border:1px solid var(--border-2);border-radius:var(--radius-2);color:var(--text-heading);font:400 13px var(--font-sans);cursor:pointer;transition:border-color var(--dur-1) var(--ease)}
.tpx-select:hover:not(:disabled){border-color:var(--fg-3)}
.tpx-select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.tpx-select:disabled{opacity:.45;cursor:not-allowed}
.tpx-select-chev{position:absolute;right:9px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--text-muted);font:400 10px var(--font-mono)}`;
function Select({
  label,
  hint,
  options,
  children,
  className = "",
  style,
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-select-css", css);
  const el = /*#__PURE__*/React.createElement("span", {
    className: "tpx-select-wrap"
  }, /*#__PURE__*/React.createElement("select", _extends({
    className: `tpx-select ${className}`
  }, rest), options ? options.map(o => typeof o === "string" ? /*#__PURE__*/React.createElement("option", {
    key: o,
    value: o
  }, o) : /*#__PURE__*/React.createElement("option", {
    key: o.value,
    value: o.value
  }, o.label)) : children), /*#__PURE__*/React.createElement("span", {
    className: "tpx-select-chev"
  }, "\u25BE"));
  if (!label && !hint) return el;
  return /*#__PURE__*/React.createElement("label", {
    className: "tpx-field",
    style: style
  }, label ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-field-label"
  }, label) : null, el, hint ? /*#__PURE__*/React.createElement("span", {
    className: "tpx-field-hint"
  }, hint) : null);
}
Object.assign(__ds_scope, { Select });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Select.jsx", error: String((e && e.message) || e) }); }

// components/forms/Switch.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-switch{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-switch input{position:absolute;opacity:0;width:0;height:0}
.tpx-switch-track{width:32px;height:18px;border-radius:999px;background:var(--border-2);position:relative;transition:background var(--dur-1) var(--ease);flex:none}
.tpx-switch-track::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:999px;background:var(--fg-1);transition:transform var(--dur-1) var(--ease)}
.tpx-switch input:checked + .tpx-switch-track{background:var(--accent)}
.tpx-switch input:checked + .tpx-switch-track::after{transform:translateX(14px);background:var(--accent-fg)}
.tpx-switch input:focus-visible + .tpx-switch-track{box-shadow:var(--ring)}
.tpx-switch--disabled{opacity:.45;cursor:not-allowed}`;
function Switch({
  label,
  disabled,
  className = "",
  style,
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-switch-css", css);
  return /*#__PURE__*/React.createElement("label", {
    className: `tpx-switch ${disabled ? "tpx-switch--disabled" : ""} ${className}`,
    style: style
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "checkbox",
    role: "switch",
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "tpx-switch-track"
  }), label ? /*#__PURE__*/React.createElement("span", null, label) : null);
}
Object.assign(__ds_scope, { Switch });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Switch.jsx", error: String((e && e.message) || e) }); }

// components/navigation/Tabs.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-tabs{display:flex;gap:2px;border-bottom:1px solid var(--border-1)}
.tpx-tab{all:unset;cursor:pointer;padding:8px 12px;font:500 13px var(--font-sans);color:var(--text-muted);border-bottom:2px solid transparent;margin-bottom:-1px;transition:color var(--dur-1) var(--ease)}
.tpx-tab:hover{color:var(--text-heading)}
.tpx-tab:focus-visible{box-shadow:var(--ring);border-radius:var(--radius-1)}
.tpx-tab--active{color:var(--text-heading);border-bottom-color:var(--accent)}
.tpx-tab-count{font:400 11px var(--font-mono);color:var(--text-muted);margin-left:6px}`;
function Tabs({
  items,
  active,
  onChange,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-tabs-css", css);
  return /*#__PURE__*/React.createElement("div", _extends({
    role: "tablist",
    className: `tpx-tabs ${className}`
  }, rest), items.map(it => {
    const item = typeof it === "string" ? {
      id: it,
      label: it
    } : it;
    return /*#__PURE__*/React.createElement("button", {
      key: item.id,
      role: "tab",
      "aria-selected": active === item.id,
      className: `tpx-tab ${active === item.id ? "tpx-tab--active" : ""}`,
      onClick: () => onChange && onChange(item.id)
    }, item.label, item.count != null ? /*#__PURE__*/React.createElement("span", {
      className: "tpx-tab-count"
    }, item.count) : null);
  }));
}
Object.assign(__ds_scope, { Tabs });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/navigation/Tabs.jsx", error: String((e && e.message) || e) }); }

// components/overlay/Dialog.jsx
try { (() => {
const css = `
.tpx-dialog-scrim{position:fixed;inset:0;background:var(--scrim);display:flex;align-items:center;justify-content:center;z-index:100;animation:tpxFadeIn var(--dur-2) var(--ease)}
.tpx-dialog{width:min(480px,calc(100vw - 48px));background:var(--surface-card);border:1px solid var(--border-2);border-radius:var(--radius-3);box-shadow:var(--shadow-3);animation:tpxDialogIn var(--dur-3) var(--ease)}
.tpx-dialog-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--border-1)}
.tpx-dialog-title{font:var(--text-h3);color:var(--text-heading)}
.tpx-dialog-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 14px var(--font-mono);padding:2px 6px;border-radius:var(--radius-1)}
.tpx-dialog-x:hover{color:var(--text-heading);background:var(--surface-raised)}
.tpx-dialog-body{padding:18px;font:var(--font-body);color:var(--text-body)}
.tpx-dialog-foot{display:flex;justify-content:flex-end;gap:8px;padding:14px 18px;border-top:1px solid var(--border-1)}
@keyframes tpxFadeIn{from{opacity:0}}
@keyframes tpxDialogIn{from{opacity:0;transform:translateY(8px)}}`;
function Dialog({
  open,
  title,
  onClose,
  footer,
  children
}) {
  __ds_scope.ensureTpxCss("tpx-dialog-css", css);
  if (!open) return null;
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-dialog-scrim",
    onClick: e => {
      if (e.target === e.currentTarget && onClose) onClose();
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "tpx-dialog",
    role: "dialog",
    "aria-modal": "true"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-dialog-head"
  }, /*#__PURE__*/React.createElement("span", {
    className: "tpx-dialog-title"
  }, title), onClose ? /*#__PURE__*/React.createElement("button", {
    className: "tpx-dialog-x",
    "aria-label": "Close",
    onClick: onClose
  }, "\u2715") : null), /*#__PURE__*/React.createElement("div", {
    className: "tpx-dialog-body"
  }, children), footer ? /*#__PURE__*/React.createElement("footer", {
    className: "tpx-dialog-foot"
  }, footer) : null));
}
Object.assign(__ds_scope, { Dialog });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/overlay/Dialog.jsx", error: String((e && e.message) || e) }); }

// components/overlay/Tooltip.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = `
.tpx-tip{position:relative;display:inline-flex}
.tpx-tip-bubble{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);background:var(--surface-raised);border:1px solid var(--border-2);color:var(--text-heading);font:400 12px var(--font-sans);padding:5px 9px;border-radius:var(--radius-2);white-space:nowrap;box-shadow:var(--shadow-2);opacity:0;pointer-events:none;transition:opacity var(--dur-1) var(--ease);z-index:50}
.tpx-tip:hover .tpx-tip-bubble,.tpx-tip:focus-within .tpx-tip-bubble{opacity:1}
.tpx-tip-bubble--mono{font:400 11.5px var(--font-mono)}`;
function Tooltip({
  label,
  mono,
  children,
  className = "",
  ...rest
}) {
  __ds_scope.ensureTpxCss("tpx-tip-css", css);
  return /*#__PURE__*/React.createElement("span", _extends({
    className: `tpx-tip ${className}`
  }, rest), children, /*#__PURE__*/React.createElement("span", {
    role: "tooltip",
    className: `tpx-tip-bubble ${mono ? "tpx-tip-bubble--mono" : ""}`
  }, label));
}
Object.assign(__ds_scope, { Tooltip });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/overlay/Tooltip.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/AgentScreen.jsx
try { (() => {
const {
  Card,
  Badge,
  Button,
  StatusDot,
  CapabilityChip
} = window.TrusplexDesignSystem_143d69;
function AgentScreen() {
  const [approved, setApproved] = React.useState(false);
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-main"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-main-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", {
    className: "tpx-h1"
  }, "Agent"), /*#__PURE__*/React.createElement("p", {
    className: "tpx-sub"
  }, "One normalized surface \xB7 14 capabilities \xB7 2 tools exposed")), /*#__PURE__*/React.createElement(StatusDot, {
    status: "ok",
    label: "Connected \xB7 session #142",
    pulse: true
  })), /*#__PURE__*/React.createElement("div", {
    className: "tpx-agent-log"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tpx-agent-msg you"
  }, /*#__PURE__*/React.createElement("div", {
    className: "who"
  }, "you"), /*#__PURE__*/React.createElement("p", null, "Email is silently failing but the deploy went green. What's wrong?")), /*#__PURE__*/React.createElement("div", {
    className: "tpx-agent-msg"
  }, /*#__PURE__*/React.createElement("div", {
    className: "who"
  }, "agent"), /*#__PURE__*/React.createElement("p", null, "Read ", /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "email_sending",
    tier: 1
  }), " and ", /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "dns",
    tier: 1
  }), " \u2014 the DKIM record ", /*#__PURE__*/React.createElement("code", null, "resend._domainkey"), " was never propagated after last week's registrar move. Bounce rate rose to 34% the same day."), /*#__PURE__*/React.createElement("div", {
    className: "tpx-agent-proposal"
  }, /*#__PURE__*/React.createElement("div", {
    className: "k"
  }, "proposed write \xB7 awaiting approval"), /*#__PURE__*/React.createElement("pre", {
    className: "tpx-diff"
  }, /*#__PURE__*/React.createElement("span", {
    className: "add"
  }, "+ TXT resend._domainkey.acme.dev  p=MIGfMA0GCSqGSIb3\u2026")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 8,
      alignItems: "center"
    }
  }, approved ? /*#__PURE__*/React.createElement(Badge, {
    tone: "ok"
  }, "Applied \xB7 audited") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Button, {
    size: "sm",
    onClick: () => setApproved(true)
  }, "Approve & apply"), /*#__PURE__*/React.createElement(Button, {
    size: "sm",
    variant: "secondary"
  }, "Edit")), /*#__PURE__*/React.createElement("span", {
    className: "dim",
    style: {
      font: "var(--text-small)"
    }
  }, "No linked writes \xB7 scope ok"))))));
}
window.TPXAgentScreen = AgentScreen;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/AgentScreen.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/AuditScreen.jsx
try { (() => {
const {
  Card,
  Badge,
  Tag
} = window.TrusplexDesignSystem_143d69;
function AuditScreen() {
  const d = window.TPX_DATA;
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-main"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-main-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", {
    className: "tpx-h1"
  }, "Audit log"), /*#__PURE__*/React.createElement("p", {
    className: "tpx-sub"
  }, "Every write, human or agent \u2014 actor, provider, diff")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Tag, {
    mono: true,
    onRemove: () => {}
  }, "project:acme-web"), /*#__PURE__*/React.createElement(Tag, {
    mono: true,
    onRemove: () => {}
  }, "action:write"))), /*#__PURE__*/React.createElement(Card, {
    flush: true
  }, /*#__PURE__*/React.createElement("table", {
    className: "tpx-table"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null, "actor"), /*#__PURE__*/React.createElement("th", null, "action"), /*#__PURE__*/React.createElement("th", null, "target"), /*#__PURE__*/React.createElement("th", null, "note"), /*#__PURE__*/React.createElement("th", null, "when"))), /*#__PURE__*/React.createElement("tbody", null, d.audit.map((a, i) => /*#__PURE__*/React.createElement("tr", {
    key: i
  }, /*#__PURE__*/React.createElement("td", null, a.actor === "agent" ? /*#__PURE__*/React.createElement(Badge, {
    tone: "accent"
  }, "agent") : /*#__PURE__*/React.createElement(Badge, null, "you")), /*#__PURE__*/React.createElement("td", {
    className: "mono dim"
  }, a.action), /*#__PURE__*/React.createElement("td", {
    className: "mono"
  }, a.target), /*#__PURE__*/React.createElement("td", {
    className: "dim"
  }, a.note), /*#__PURE__*/React.createElement("td", {
    className: "mono dim"
  }, a.time)))))));
}
window.TPXAuditScreen = AuditScreen;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/AuditScreen.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/DnsScreen.jsx
try { (() => {
const {
  Card,
  Badge,
  TierBadge,
  CapabilityChip,
  StatusDot,
  Button,
  IconButton,
  Tabs,
  Switch,
  Dialog
} = window.TrusplexDesignSystem_143d69;
function DnsScreen() {
  const d = window.TPX_DATA;
  const [tab, setTab] = React.useState("records");
  const [confirm, setConfirm] = React.useState(null); // record name pending proxied toggle
  const [rows, setRows] = React.useState(d.records);
  const apply = () => {
    setRows(rows.map(r => r.name === confirm ? {
      ...r,
      proxied: !r.proxied
    } : r));
    setConfirm(null);
  };
  const pending = rows.find(r => r.name === confirm);
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-main"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-main-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      alignItems: "center",
      gap: 10
    }
  }, /*#__PURE__*/React.createElement("h1", {
    className: "tpx-h1 mono"
  }, "dns"), /*#__PURE__*/React.createElement(TierBadge, {
    tier: 1
  }), /*#__PURE__*/React.createElement(Badge, {
    tone: "warn"
  }, "Drift")), /*#__PURE__*/React.createElement("p", {
    className: "tpx-sub"
  }, "zone acme.dev \xB7 Cloudflare \xB7 last re-read 40s ago")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Button, {
    variant: "secondary",
    size: "sm"
  }, "Re-read"), /*#__PURE__*/React.createElement(Button, {
    size: "sm"
  }, "Add record"))), /*#__PURE__*/React.createElement(Tabs, {
    items: [{
      id: "records",
      label: "Records",
      count: rows.length
    }, {
      id: "extensions",
      label: "Extensions",
      count: 1
    }, {
      id: "audit",
      label: "Audit"
    }, {
      id: "settings",
      label: "Settings"
    }],
    active: tab,
    onChange: setTab
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      height: 16
    }
  }), /*#__PURE__*/React.createElement(Card, {
    flush: true
  }, /*#__PURE__*/React.createElement("table", {
    className: "tpx-table"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null, "type"), /*#__PURE__*/React.createElement("th", null, "name"), /*#__PURE__*/React.createElement("th", null, "value"), /*#__PURE__*/React.createElement("th", null, "ttl"), /*#__PURE__*/React.createElement("th", null, "proxied"), /*#__PURE__*/React.createElement("th", null, "portability"), /*#__PURE__*/React.createElement("th", null))), /*#__PURE__*/React.createElement("tbody", null, rows.map(r => /*#__PURE__*/React.createElement("tr", {
    key: r.name + r.type,
    className: r.status !== "ok" ? "attn" : ""
  }, /*#__PURE__*/React.createElement("td", {
    className: "mono dim"
  }, r.type), /*#__PURE__*/React.createElement("td", {
    className: "mono"
  }, r.name), /*#__PURE__*/React.createElement("td", {
    className: "mono dim",
    style: {
      maxWidth: 210,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap"
    }
  }, r.value), /*#__PURE__*/React.createElement("td", {
    className: "mono dim"
  }, r.ttl), /*#__PURE__*/React.createElement("td", null, r.proxied === null ? /*#__PURE__*/React.createElement("span", {
    className: "dim"
  }, "\u2014") : /*#__PURE__*/React.createElement(Switch, {
    checked: r.proxied,
    onChange: () => setConfirm(r.name)
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(Badge, {
    tone: r.portability === "proprietary" ? "accent" : "ok"
  }, r.portability)), /*#__PURE__*/React.createElement("td", {
    style: {
      textAlign: "right"
    }
  }, r.status === "danger" ? /*#__PURE__*/React.createElement(Badge, {
    tone: "danger"
  }, "not propagated") : r.status === "warn" ? /*#__PURE__*/React.createElement(Badge, {
    tone: "warn"
  }, "p=none") : /*#__PURE__*/React.createElement(IconButton, {
    size: "sm",
    label: "Copy value"
  }, /*#__PURE__*/React.createElement("i", {
    "data-lucide": "copy"
  })))))))), /*#__PURE__*/React.createElement(Dialog, {
    open: !!confirm,
    title: "Apply 2 linked changes",
    onClose: () => setConfirm(null),
    footer: /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(Button, {
      variant: "secondary",
      onClick: () => setConfirm(null)
    }, "Cancel"), /*#__PURE__*/React.createElement(Button, {
      onClick: apply
    }, "Apply both"))
  }, /*#__PURE__*/React.createElement("p", {
    style: {
      marginBottom: 10
    }
  }, "Toggling ", /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "edge_proxy",
    tier: 2
  }), " is a linked write \u2014 it also rewrites this DNS record:"), pending ? /*#__PURE__*/React.createElement("pre", {
    className: "tpx-diff"
  }, /*#__PURE__*/React.createElement("span", {
    className: "del"
  }, "- ", pending.type, " ", pending.name, "  proxied: ", String(pending.proxied)), "\n", /*#__PURE__*/React.createElement("span", {
    className: "add"
  }, "+ ", pending.type, " ", pending.name, "  proxied: ", String(!pending.proxied))) : null, /*#__PURE__*/React.createElement("p", {
    className: "dim",
    style: {
      marginTop: 10,
      font: "var(--text-small)"
    }
  }, "Both writes are audited with actor, provider, and diff.")));
}
window.TPXDnsScreen = DnsScreen;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/DnsScreen.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/OverviewScreen.jsx
try { (() => {
const {
  Card,
  Badge,
  TierBadge,
  CapabilityChip,
  StatusDot,
  Button
} = window.TrusplexDesignSystem_143d69;
function OverviewScreen({
  setView
}) {
  const d = window.TPX_DATA;
  const issues = d.capabilities.filter(c => c.status === "warn" || c.status === "danger");
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-main"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-main-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", {
    className: "tpx-h1"
  }, "Overview"), /*#__PURE__*/React.createElement("p", {
    className: "tpx-sub"
  }, "9 capabilities \xB7 5 providers \xB7 1 audit trail")), /*#__PURE__*/React.createElement(Button, {
    variant: "secondary",
    size: "sm"
  }, "Re-read all state")), issues.length ? /*#__PURE__*/React.createElement("div", {
    className: "tpx-banner"
  }, /*#__PURE__*/React.createElement(StatusDot, {
    status: "danger"
  }), /*#__PURE__*/React.createElement("span", null, /*#__PURE__*/React.createElement("b", null, issues.length, " capabilities need attention."), " email_sending: DKIM record never propagated after the registrar move."), /*#__PURE__*/React.createElement(Button, {
    size: "sm",
    onClick: () => setView("agent")
  }, "Ask the agent")) : null, /*#__PURE__*/React.createElement("div", {
    className: "tpx-grid"
  }, d.capabilities.map(c => /*#__PURE__*/React.createElement("button", {
    key: c.id,
    className: "tpx-cap-card",
    onClick: () => setView(c.id === "dns" ? "dns" : "dns")
  }, /*#__PURE__*/React.createElement("div", {
    className: "tpx-cap-card-top"
  }, /*#__PURE__*/React.createElement("span", {
    className: "mono"
  }, c.id), /*#__PURE__*/React.createElement(TierBadge, {
    tier: c.tier,
    compact: true
  })), /*#__PURE__*/React.createElement("div", {
    className: "tpx-cap-card-mid"
  }, /*#__PURE__*/React.createElement(StatusDot, {
    status: c.status,
    label: c.detail
  })), /*#__PURE__*/React.createElement("div", {
    className: "tpx-cap-card-bot"
  }, c.provider)))));
}
window.TPXOverviewScreen = OverviewScreen;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/OverviewScreen.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/PortabilityScreen.jsx
try { (() => {
const {
  Card,
  Badge,
  Button,
  CapabilityChip
} = window.TrusplexDesignSystem_143d69;
function PortabilityScreen() {
  const d = window.TPX_DATA;
  return /*#__PURE__*/React.createElement("div", {
    className: "tpx-main"
  }, /*#__PURE__*/React.createElement("header", {
    className: "tpx-main-head"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h1", {
    className: "tpx-h1"
  }, "Portability ledger"), /*#__PURE__*/React.createElement("p", {
    className: "tpx-sub"
  }, "Lock-in as a number, not a feeling")), /*#__PURE__*/React.createElement(Button, {
    size: "sm"
  }, "Generate migration report")), /*#__PURE__*/React.createElement("div", {
    className: "tpx-stats"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tpx-stat"
  }, /*#__PURE__*/React.createElement("div", {
    className: "k"
  }, "extension portability ratio"), /*#__PURE__*/React.createElement("div", {
    className: "v"
  }, "91", /*#__PURE__*/React.createElement("span", {
    className: "dim"
  }, "%")), /*#__PURE__*/React.createElement("div", {
    className: "s dim"
  }, "standard + common / all extension uses")), /*#__PURE__*/React.createElement("div", {
    className: "tpx-stat"
  }, /*#__PURE__*/React.createElement("div", {
    className: "k"
  }, "proprietary uses"), /*#__PURE__*/React.createElement("div", {
    className: "v"
  }, "3"), /*#__PURE__*/React.createElement("div", {
    className: "s dim"
  }, "across 2 extensions")), /*#__PURE__*/React.createElement("div", {
    className: "tpx-stat"
  }, /*#__PURE__*/React.createElement("div", {
    className: "k"
  }, "hard blockers \u2192 Route53"), /*#__PURE__*/React.createElement("div", {
    className: "v",
    style: {
      color: "var(--warn)"
    }
  }, "2"), /*#__PURE__*/React.createElement("div", {
    className: "s dim"
  }, "no equivalent on target"))), /*#__PURE__*/React.createElement(Card, {
    title: "Extension usage",
    flush: true
  }, /*#__PURE__*/React.createElement("table", {
    className: "tpx-table"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", null, "extension"), /*#__PURE__*/React.createElement("th", null, "capability"), /*#__PURE__*/React.createElement("th", null, "portability"), /*#__PURE__*/React.createElement("th", null, "resources"), /*#__PURE__*/React.createElement("th", null, "blocks migration"))), /*#__PURE__*/React.createElement("tbody", null, d.extensions.map(e => /*#__PURE__*/React.createElement("tr", {
    key: e.ext
  }, /*#__PURE__*/React.createElement("td", {
    className: "mono"
  }, e.ext), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(CapabilityChip, {
    id: e.capability
  })), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement(Badge, {
    tone: e.portability === "proprietary" ? "accent" : e.portability === "common" ? "info" : "ok"
  }, e.portability)), /*#__PURE__*/React.createElement("td", {
    className: "mono dim"
  }, e.used), /*#__PURE__*/React.createElement("td", null, e.blocker ? /*#__PURE__*/React.createElement(Badge, {
    tone: "warn"
  }, "yes") : /*#__PURE__*/React.createElement("span", {
    className: "dim"
  }, "no"))))))));
}
window.TPXPortabilityScreen = PortabilityScreen;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/PortabilityScreen.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/Sidebar.jsx
try { (() => {
const {
  StatusDot
} = window.TrusplexDesignSystem_143d69;
function Sidebar({
  view,
  setView,
  theme,
  setTheme
}) {
  const caps = window.TPX_DATA.capabilities;
  const [open, setOpen] = React.useState("capabilities");
  React.useEffect(() => {
    lucide.createIcons();
  }, [open]);
  const sections = [{
    id: "capabilities",
    label: "capabilities",
    items: caps.map(c => ({
      id: c.id,
      label: c.id,
      mono: true,
      status: c.status
    }))
  }, {
    id: "plane",
    label: "control plane",
    items: [{
      id: "portability",
      label: "Portability",
      icon: "git-compare-arrows"
    }, {
      id: "audit",
      label: "Audit log",
      icon: "scroll-text"
    }, {
      id: "agent",
      label: "Agent",
      icon: "bot"
    }]
  }];
  const Item = ({
    it
  }) => /*#__PURE__*/React.createElement("button", {
    onClick: () => setView(it.id),
    className: `tpx-nav ${view === it.id ? "on" : ""}`,
    style: {
      paddingLeft: 30
    }
  }, it.icon ? /*#__PURE__*/React.createElement("i", {
    "data-lucide": it.icon
  }) : null, /*#__PURE__*/React.createElement("span", {
    className: it.mono ? "mono" : ""
  }, it.label), it.status === "warn" || it.status === "danger" ? /*#__PURE__*/React.createElement("span", {
    style: {
      marginLeft: "auto"
    }
  }, /*#__PURE__*/React.createElement(StatusDot, {
    status: it.status
  })) : null);
  return /*#__PURE__*/React.createElement("aside", {
    className: "tpx-sidebar"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tpx-side-brand"
  }, "trus", /*#__PURE__*/React.createElement("b", null, "plex")), /*#__PURE__*/React.createElement("div", {
    className: "tpx-side-project"
  }, /*#__PURE__*/React.createElement("i", {
    "data-lucide": "folder-git-2"
  }), /*#__PURE__*/React.createElement("span", null, "acme-web"), /*#__PURE__*/React.createElement("i", {
    "data-lucide": "chevrons-up-down",
    style: {
      marginLeft: "auto",
      opacity: 0.5
    }
  })), /*#__PURE__*/React.createElement("nav", {
    className: "tpx-side-nav"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => setView("overview"),
    className: `tpx-nav ${view === "overview" ? "on" : ""}`
  }, /*#__PURE__*/React.createElement("i", {
    "data-lucide": "layout-dashboard"
  }), /*#__PURE__*/React.createElement("span", null, "Overview")), sections.map(s => /*#__PURE__*/React.createElement("div", {
    key: s.id
  }, /*#__PURE__*/React.createElement("button", {
    className: "tpx-side-head",
    onClick: () => setOpen(open === s.id ? null : s.id),
    "aria-expanded": open === s.id
  }, /*#__PURE__*/React.createElement("span", {
    className: `chev ${open === s.id ? "open" : ""}`
  }, /*#__PURE__*/React.createElement("i", {
    "data-lucide": "chevron-right"
  })), s.label, /*#__PURE__*/React.createElement("span", {
    className: "count"
  }, s.items.length)), open === s.id ? s.items.map(it => /*#__PURE__*/React.createElement(Item, {
    key: it.id,
    it: it
  })) : null))), /*#__PURE__*/React.createElement("button", {
    className: "tpx-theme-toggle",
    onClick: () => setTheme(theme === "dark" ? "light" : "dark")
  }, /*#__PURE__*/React.createElement("i", {
    "data-lucide": theme === "dark" ? "sun" : "moon"
  }), theme === "dark" ? "Light theme" : "Dark theme"));
}
window.TPXSidebar = Sidebar;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/Sidebar.jsx", error: String((e && e.message) || e) }); }

// ui_kits/dashboard/data.js
try { (() => {
window.TPX_DATA = {
  project: "acme-web",
  capabilities: [{
    id: "dns",
    tier: 1,
    provider: "Cloudflare",
    status: "warn",
    detail: "3 records drifted"
  }, {
    id: "edge_proxy",
    tier: 2,
    provider: "Cloudflare",
    status: "ok",
    detail: "2 hostnames fronted"
  }, {
    id: "object_storage",
    tier: 1,
    provider: "Cloudflare R2",
    status: "ok",
    detail: "4 buckets"
  }, {
    id: "tls",
    tier: 1,
    provider: "Let's Encrypt",
    status: "ok",
    detail: "renews in 41 days"
  }, {
    id: "email_sending",
    tier: 1,
    provider: "Resend",
    status: "danger",
    detail: "DKIM not propagated"
  }, {
    id: "serverless_deploy",
    tier: 2,
    provider: "Vercel",
    status: "ok",
    detail: "deployed 2h ago"
  }, {
    id: "uptime",
    tier: 4,
    provider: "Trusplex",
    status: "ok",
    detail: "5 checks, all passing"
  }, {
    id: "feature_flags",
    tier: 4,
    provider: "Trusplex",
    status: "ok",
    detail: "12 flags · OpenFeature"
  }, {
    id: "waf_rulesets",
    tier: 3,
    provider: "Cloudflare",
    status: "idle",
    detail: "passthrough"
  }],
  records: [{
    type: "CNAME",
    name: "app.acme.dev",
    value: "acme-web.pages.dev",
    ttl: "Auto",
    proxied: true,
    portability: "proprietary",
    status: "ok"
  }, {
    type: "CNAME",
    name: "www.acme.dev",
    value: "acme-web.pages.dev",
    ttl: "Auto",
    proxied: true,
    portability: "proprietary",
    status: "ok"
  }, {
    type: "A",
    name: "acme.dev",
    value: "76.76.21.21",
    ttl: "300",
    proxied: false,
    portability: "standard",
    status: "ok"
  }, {
    type: "MX",
    name: "acme.dev",
    value: "10 mx1.resend.com",
    ttl: "3600",
    proxied: null,
    portability: "standard",
    status: "ok"
  }, {
    type: "TXT",
    name: "resend._domainkey",
    value: "p=MIGfMA0GCSqGSIb3…",
    ttl: "3600",
    proxied: null,
    portability: "standard",
    status: "danger"
  }, {
    type: "TXT",
    name: "_dmarc.acme.dev",
    value: "v=DMARC1; p=none",
    ttl: "3600",
    proxied: null,
    portability: "standard",
    status: "warn"
  }],
  audit: [{
    actor: "agent",
    action: "write",
    target: "dns · TXT resend._domainkey",
    note: "Proposed DKIM fix — approved by you",
    time: "2m ago"
  }, {
    actor: "you",
    action: "write",
    target: "edge_proxy · app.acme.dev",
    note: "Enabled proxy · linked DNS write disclosed",
    time: "1h ago"
  }, {
    actor: "agent",
    action: "read",
    target: "email_sending · bounce rate",
    note: "Debug session #142",
    time: "1h ago"
  }, {
    actor: "you",
    action: "write",
    target: "tls · acme.dev",
    note: "Forced renewal",
    time: "3d ago"
  }, {
    actor: "agent",
    action: "reconcile",
    target: "dns · zone acme.dev",
    note: "Drift: 3 records changed at provider",
    time: "3d ago"
  }],
  extensions: [{
    ext: "ext.cloudflare.proxied",
    capability: "dns",
    portability: "proprietary",
    used: 2,
    blocker: true
  }, {
    ext: "ext.cloudflare.page_rules",
    capability: "cdn_cache",
    portability: "proprietary",
    used: 1,
    blocker: true
  }, {
    ext: "ext.vercel.regions",
    capability: "serverless_deploy",
    portability: "common",
    used: 3,
    blocker: false
  }, {
    ext: "ext.resend.click_tracking",
    capability: "email_sending",
    portability: "common",
    used: 1,
    blocker: false
  }]
};
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/dashboard/data.js", error: String((e && e.message) || e) }); }

// ui_kits/website/Hero.jsx
try { (() => {
const {
  Button,
  CapabilityChip,
  Badge
} = window.TrusplexDesignSystem_143d69;
function Hero() {
  return /*#__PURE__*/React.createElement("section", {
    className: "mkt-hero"
  }, /*#__PURE__*/React.createElement("nav", {
    className: "mkt-nav"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-brand"
  }, "trus", /*#__PURE__*/React.createElement("b", null, "plex")), /*#__PURE__*/React.createElement("div", {
    className: "mkt-nav-links"
  }, /*#__PURE__*/React.createElement("a", {
    href: "#tiers"
  }, "Capabilities"), /*#__PURE__*/React.createElement("a", {
    href: "#feel"
  }, "Product"), /*#__PURE__*/React.createElement("a", {
    href: "#pricing"
  }, "Pricing"), /*#__PURE__*/React.createElement("a", {
    href: "#"
  }, "Docs")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 8
    }
  }, /*#__PURE__*/React.createElement(Button, {
    variant: "ghost",
    size: "sm"
  }, "Sign in"), /*#__PURE__*/React.createElement(Button, {
    size: "sm"
  }, "Self-host free"))), /*#__PURE__*/React.createElement("div", {
    className: "mkt-hero-body"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-kicker"
  }, "provider-agnostic control plane"), /*#__PURE__*/React.createElement("h1", null, "One contract over ", /*#__PURE__*/React.createElement("em", null, "every provider"), ".", /*#__PURE__*/React.createElement("br", null), "One dashboard. One surface", /*#__PURE__*/React.createElement("br", null), "the agent can actually see."), /*#__PURE__*/React.createElement("p", {
    className: "mkt-lede"
  }, "Your AI can already build the app. Trusplex is how it can see the app running \u2014 every provider behind one typed contract, 95% of ops in one dashboard, every write audited."), /*#__PURE__*/React.createElement("div", {
    className: "mkt-cta"
  }, /*#__PURE__*/React.createElement(Button, {
    size: "lg"
  }, "Self-host free"), /*#__PURE__*/React.createElement(Button, {
    size: "lg",
    variant: "secondary"
  }, "Read the capability map")), /*#__PURE__*/React.createElement("div", {
    className: "mkt-caps"
  }, /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "dns",
    tier: 1
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "object_storage",
    tier: 1
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "tls",
    tier: 1
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "email_sending",
    tier: 1
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "edge_proxy",
    tier: 2
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "cdn_cache",
    tier: 2
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "uptime",
    tier: 4
  }), /*#__PURE__*/React.createElement(CapabilityChip, {
    id: "feature_flags",
    tier: 4
  }))));
}
window.MktHero = Hero;
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Hero.jsx", error: String((e && e.message) || e) }); }

// ui_kits/website/Sections.jsx
try { (() => {
const {
  Button,
  TierBadge,
  Badge
} = window.TrusplexDesignSystem_143d69;
function Tiers() {
  const tiers = [{
    t: 1,
    name: "Normalize",
    desc: "A real cross-vendor standard exists and will hold. Full typed common interface.",
    ex: "DNS · S3 · ACME · SMTP · OIDC · OCI"
  }, {
    t: 2,
    name: "Wrap",
    desc: "Lifecycle verbs normalize; provider config stays a declared, typed extension.",
    ex: "deploys · edge functions · CI/CD · secrets"
  }, {
    t: 3,
    name: "Passthrough",
    desc: "Genuinely irreducible. Provider-shaped UI, no abstraction pretense.",
    ex: "Durable Objects · WAF rule bodies"
  }, {
    t: 4,
    name: "Capture",
    desc: "Own the implementation, emit an open standard anyone can swap against.",
    ex: "uptime → OTLP · flags → OpenFeature"
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "mkt-section",
    id: "tiers"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-rule"
  }, /*#__PURE__*/React.createElement("i", {
    className: "a"
  }), /*#__PURE__*/React.createElement("i", {
    className: "b"
  }), /*#__PURE__*/React.createElement("i", {
    className: "c"
  })), /*#__PURE__*/React.createElement("div", {
    className: "mkt-kicker"
  }, "four honest tiers"), /*#__PURE__*/React.createElement("h2", null, "Capabilities, not vendors."), /*#__PURE__*/React.createElement("p", {
    className: "mkt-lede"
  }, "Fifteen years of abstraction libraries died in the lowest-common-denominator trap. Trusplex admits up front which capabilities normalize \u2014 and which never will."), /*#__PURE__*/React.createElement("div", {
    className: "mkt-tier-grid"
  }, tiers.map(x => /*#__PURE__*/React.createElement("div", {
    key: x.t,
    className: "mkt-tier-card"
  }, /*#__PURE__*/React.createElement(TierBadge, {
    tier: x.t
  }), /*#__PURE__*/React.createElement("p", null, x.desc), /*#__PURE__*/React.createElement("code", null, x.ex)))));
}
function Feel() {
  const rows = [{
    k: "Launching",
    body: "Domain, zone, cert, bucket, env vars, uptime check, SPF/DKIM/DMARC — one screen, one audit trail, and a validator that knows p=none isn't finished.",
    was: "six dashboards, one hour"
  }, {
    k: "Debugging at 2am",
    body: "The agent queries typed cross-provider state, finds the DKIM record that never propagated, proposes a diff, discloses the linked write, and waits for your approval.",
    was: "forty minutes of copy-paste"
  }, {
    k: "Quoting a migration",
    body: "Query the portability ledger: fourteen resources on proprietary extensions, three hard blockers. A scoped, defensible proposal in an afternoon.",
    was: "a guess and a prayer"
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "mkt-section",
    id: "feel"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-rule"
  }, /*#__PURE__*/React.createElement("i", {
    className: "a"
  }), /*#__PURE__*/React.createElement("i", {
    className: "b"
  }), /*#__PURE__*/React.createElement("i", {
    className: "c"
  })), /*#__PURE__*/React.createElement("div", {
    className: "mkt-kicker"
  }, "what it feels like"), /*#__PURE__*/React.createElement("h2", null, "The round-trip costs one message."), /*#__PURE__*/React.createElement("div", {
    className: "mkt-feel-grid"
  }, rows.map(r => /*#__PURE__*/React.createElement("div", {
    key: r.k,
    className: "mkt-feel-card"
  }, /*#__PURE__*/React.createElement("h3", null, r.k), /*#__PURE__*/React.createElement("p", null, r.body), /*#__PURE__*/React.createElement("div", {
    className: "was"
  }, "was: ", r.was)))));
}
function Pricing() {
  const plans = [{
    name: "Self-host",
    price: "$0",
    desc: "Full single-operator capability. Source-available — the anti-lock-in promise, kept.",
    cta: "Read the source",
    v: "secondary"
  }, {
    name: "Solo Cloud",
    price: "$15",
    per: "/mo",
    desc: "Hosted, one operator, generous providers and projects, agent credits included.",
    cta: "Start free",
    v: "primary"
  }, {
    name: "Team / Agency",
    price: "$32",
    per: "/seat/mo",
    desc: "Unlimited providers, more clients, SSO, RBAC, a larger agent pool.",
    cta: "Start a team",
    v: "secondary"
  }];
  return /*#__PURE__*/React.createElement("section", {
    className: "mkt-section",
    id: "pricing"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-rule"
  }, /*#__PURE__*/React.createElement("i", {
    className: "a"
  }), /*#__PURE__*/React.createElement("i", {
    className: "b"
  }), /*#__PURE__*/React.createElement("i", {
    className: "c"
  })), /*#__PURE__*/React.createElement("div", {
    className: "mkt-kicker"
  }, "pricing"), /*#__PURE__*/React.createElement("h2", null, "Charge for the operator and the agent.", /*#__PURE__*/React.createElement("br", null), "Never for breadth."), /*#__PURE__*/React.createElement("div", {
    className: "mkt-price-grid"
  }, plans.map(p => /*#__PURE__*/React.createElement("div", {
    key: p.name,
    className: `mkt-price-card ${p.v === "primary" ? "hot" : ""}`
  }, /*#__PURE__*/React.createElement("div", {
    className: "name"
  }, p.name), /*#__PURE__*/React.createElement("div", {
    className: "price"
  }, p.price, /*#__PURE__*/React.createElement("span", null, p.per || "")), /*#__PURE__*/React.createElement("p", null, p.desc), /*#__PURE__*/React.createElement(Button, {
    variant: p.v === "primary" ? "primary" : "secondary",
    style: {
      width: "100%"
    }
  }, p.cta)))), /*#__PURE__*/React.createElement("p", {
    className: "mkt-fine"
  }, "Agent credits are prepaid and metered on write-actions, with hard guardrails. Reads stay free \u2014 the whole point is the complete view."));
}
function Footer() {
  return /*#__PURE__*/React.createElement("footer", {
    className: "mkt-footer"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mkt-brand"
  }, "trus", /*#__PURE__*/React.createElement("b", null, "plex")), /*#__PURE__*/React.createElement("div", {
    className: "mkt-footer-links"
  }, /*#__PURE__*/React.createElement("a", {
    href: "#"
  }, "Capability map"), /*#__PURE__*/React.createElement("a", {
    href: "#"
  }, "Docs"), /*#__PURE__*/React.createElement("a", {
    href: "#"
  }, "Source"), /*#__PURE__*/React.createElement("a", {
    href: "#"
  }, "Portability ledger")), /*#__PURE__*/React.createElement("code", {
    className: "dim"
  }, "$ trus dns diff --zone acme.dev"));
}
Object.assign(window, {
  MktTiers: Tiers,
  MktFeel: Feel,
  MktPricing: Pricing,
  MktFooter: Footer
});
})(); } catch (e) { __ds_ns.__errors.push({ path: "ui_kits/website/Sections.jsx", error: String((e && e.message) || e) }); }

__ds_ns.Button = __ds_scope.Button;

__ds_ns.IconButton = __ds_scope.IconButton;

__ds_ns.Badge = __ds_scope.Badge;

__ds_ns.CapabilityChip = __ds_scope.CapabilityChip;

__ds_ns.Card = __ds_scope.Card;

__ds_ns.StatusDot = __ds_scope.StatusDot;

__ds_ns.Tag = __ds_scope.Tag;

__ds_ns.TierBadge = __ds_scope.TierBadge;

__ds_ns.Toast = __ds_scope.Toast;

__ds_ns.Checkbox = __ds_scope.Checkbox;

__ds_ns.Input = __ds_scope.Input;

__ds_ns.Radio = __ds_scope.Radio;

__ds_ns.Select = __ds_scope.Select;

__ds_ns.Switch = __ds_scope.Switch;

__ds_ns.Tabs = __ds_scope.Tabs;

__ds_ns.Dialog = __ds_scope.Dialog;

__ds_ns.Tooltip = __ds_scope.Tooltip;

})();
